import {
  ERTArrayType,
  ERTReading,
  GeoCoordinate,
  HardwareConnectionMode,
  LorenzChannelSample
} from '../../types/geophysics';
import { estimateEffectiveDepth } from '../dsp/ertInversion';
import { parseNmeaSentence } from '../parsers/scientificFormats';
import { synthesizeLorenzChannels } from '../dsp/metalDecay';

/**
 * Universal Live Hardware Bridge for wahidgold9 3D:
 * - Web Bluetooth BLE GATT (Nordic UART Service) -> ESP32 ERT Pro on Android/Windows/macOS
 * - Web Serial API (115200 baud) -> USB-Serial / Bluetooth Classic COM (ESP32, Lorenz Z2 logger)
 * - WebSocket (ws://192.168.4.1/ws) -> ESP32 Wi-Fi AP mode (works on iPad/iPhone Safari!)
 * - Realistic Hardware Simulator (for indoor training & UI verification)
 */

const NUS_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const NUS_TX_CHAR_UUID = '6e400002-b5a3-f393-e0a9-e50e24dcca9e'; // write to ESP32
const NUS_RX_CHAR_UUID = '6e400003-b5a3-f393-e0a9-e50e24dcca9e'; // notify from ESP32

export interface MinelabWirelessPacket {
  rmsDb: number;
  deltaDb: number;
  pitchHz: number;
  deltaHz: number;
  anomaly: number;
  peak: number;
  clip: boolean;
}

export interface HardwareTelemetryCallbacks {
  onReading: (reading: ERTReading) => void;
  onLorenzSample?: (sample: LorenzChannelSample) => void;
  onGpsFix?: (gps: GeoCoordinate) => void;
  onMinelabTelemetry?: (pkt: MinelabWirelessPacket) => void;
  onLog: (line: string) => void;
  onStatusChange: (mode: HardwareConnectionMode, deviceName: string) => void;
  onError: (msg: string) => void;
}

export class HardwareBridge {
  private mode: HardwareConnectionMode = 'disconnected';
  private deviceName = '';
  private callbacks: HardwareTelemetryCallbacks;

  // Web Bluetooth handles
  private bleDevice: unknown = null;
  private bleTxChar: { writeValue: (buf: BufferSource) => Promise<void> } | null = null;

  // Web Serial handles
  private serialPort: {
    open: (opts: { baudRate: number }) => Promise<void>;
    close: () => Promise<void>;
    readable: ReadableStream<Uint8Array> | null;
    writable: WritableStream<Uint8Array> | null;
  } | null = null;
  private serialReader: ReadableStreamDefaultReader<Uint8Array> | null = null;

  // WebSocket handle
  private ws: WebSocket | null = null;
  private textBuffer = '';
  private simLorenzTimer: number | null = null;
  private simStep = 0;

  constructor(callbacks: HardwareTelemetryCallbacks) {
    this.callbacks = callbacks;
  }

  getMode(): HardwareConnectionMode {
    return this.mode;
  }

  getDeviceName(): string {
    return this.deviceName;
  }

  static isBleSupported(): boolean {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  static isSerialSupported(): boolean {
    return typeof navigator !== 'undefined' && 'serial' in navigator;
  }

  async connectBLE(): Promise<void> {
    if (!HardwareBridge.isBleSupported()) {
      throw new Error('متصفحك لا يدعم Web Bluetooth. استخدم Chrome/Edge أو وضع Wi-Fi WebSocket (للآيباد/الآيفون).');
    }
    const nav = navigator as unknown as {
      bluetooth: {
        requestDevice: (opts: unknown) => Promise<{
          name?: string;
          gatt: {
            connect: () => Promise<{
              getPrimaryService: (u: string) => Promise<{
                getCharacteristic: (u: string) => Promise<{
                  startNotifications?: () => Promise<void>;
                  addEventListener?: (ev: string, fn: (e: { target: { value: DataView } }) => void) => void;
                  writeValue: (buf: BufferSource) => Promise<void>;
                }>;
              }>;
            }>;
          };
          addEventListener?: (ev: string, fn: () => void) => void;
        }>;
      };
    };

    const device = await nav.bluetooth.requestDevice({
      filters: [{ services: [NUS_SERVICE_UUID] }, { namePrefix: 'WahidGold9' }, { namePrefix: 'GeoScan' }],
      optionalServices: [NUS_SERVICE_UUID]
    });

    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(NUS_SERVICE_UUID);
    const rxChar = await service.getCharacteristic(NUS_RX_CHAR_UUID);
    const txChar = await service.getCharacteristic(NUS_TX_CHAR_UUID);

    if (rxChar.startNotifications && rxChar.addEventListener) {
      await rxChar.startNotifications();
      rxChar.addEventListener('characteristicvaluechanged', (ev) => {
        const dv = ev.target.value;
        const decoder = new TextDecoder();
        this.ingestChunk(decoder.decode(dv));
      });
    }

    device.addEventListener?.('gattserverdisconnected', () => {
      this.mode = 'disconnected';
      this.deviceName = '';
      this.callbacks.onStatusChange('disconnected', '');
      this.callbacks.onLog('⚠ انقطع اتصال البلوتوث (BLE).');
    });

    this.bleDevice = device;
    this.bleTxChar = txChar;
    this.mode = 'ble';
    this.deviceName = device.name || 'WahidGold9_ERT_Pro';
    this.callbacks.onStatusChange('ble', this.deviceName);
    this.callbacks.onLog(`✓ متصل عبر BLE: ${this.deviceName}`);
  }

  async connectSerial(baudRate = 115200): Promise<void> {
    if (!HardwareBridge.isSerialSupported()) {
      throw new Error('متصفحك لا يدعم Web Serial API. استخدم Chrome/Edge على الحاسوب أو وضع Wi-Fi WebSocket.');
    }
    const nav = navigator as unknown as {
      serial: {
        requestPort: () => Promise<{
          open: (opts: { baudRate: number }) => Promise<void>;
          close: () => Promise<void>;
          readable: ReadableStream<Uint8Array> | null;
          writable: WritableStream<Uint8Array> | null;
        }>;
      };
    };

    const port = await nav.serial.requestPort();
    await port.open({ baudRate });
    this.serialPort = port;
    this.mode = 'serial';
    this.deviceName = `USB Serial (${baudRate})`;
    this.callbacks.onStatusChange('serial', this.deviceName);
    this.callbacks.onLog(`✓ متصل عبر USB Serial بسرعة ${baudRate}`);

    if (port.readable) {
      this.serialReader = port.readable.getReader();
      const decoder = new TextDecoder();
      (async () => {
        try {
          while (this.serialReader) {
            const { value, done } = await this.serialReader.read();
            if (done) break;
            if (value) this.ingestChunk(decoder.decode(value));
          }
        } catch (err) {
          this.callbacks.onLog(`خطأ قراءة Serial: ${String(err)}`);
        }
      })();
    }
  }

  async connectWebSocket(url = 'ws://192.168.4.1/ws'): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error(`انتهت مهلة الاتصال بالخادم ${url}`));
      }, 6000);

      ws.onopen = () => {
        clearTimeout(timer);
        this.ws = ws;
        this.mode = 'websocket';
        this.deviceName = url;
        this.callbacks.onStatusChange('websocket', url);
        this.callbacks.onLog(`✓ متصل عبر Wi-Fi WebSocket: ${url}`);
        resolve();
      };
      ws.onmessage = (e) => {
        this.ingestChunk(typeof e.data === 'string' ? e.data + '\n' : '');
      };
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new Error(`فشل الاتصال بـ ${url}. تأكد من الاتصال بشبكة Wi-Fi الخاصة بـ ESP32.`));
      };
      ws.onclose = () => {
        if (this.mode === 'websocket') {
          this.mode = 'disconnected';
          this.deviceName = '';
          this.callbacks.onStatusChange('disconnected', '');
          this.callbacks.onLog('⚠ انقطع اتصال Wi-Fi WebSocket.');
        }
      };
    });
  }

  connectSimulator(): void {
    this.disconnect();
    this.mode = 'simulator';
    this.deviceName = 'ESP32 ERT + Lorenz Z2 Simulator';
    this.callbacks.onStatusChange('simulator', this.deviceName);
    this.callbacks.onLog('✓ تم تفعيل محاكي الأجهزة الواقعي (ERT + Lorenz Z2).');
  }

  startLorenzSimulatorStream(): void {
    this.connectSimulator();
    this.deviceName = 'Lorenz Deepmax Z2 (Live Stream Sim)';
    this.callbacks.onStatusChange('simulator', this.deviceName);
    this.simStep = 0;
    this.callbacks.onLog('✓ بدء بث Lorenz Z2 (6 قنوات PI) لحظياً إلى العارض 3D...');

    this.simLorenzTimer = window.setInterval(() => {
      const idx = this.simStep++;
      const gx = idx % 7;
      const gy = Math.floor(idx / 7) % 7;
      const x = gx * 1.5;
      const y = gy * 1.5;
      const distGold = Math.hypot(x - 4.5, y - 4.5);
      const distIron = Math.hypot(x - 8.2, y - 2.0);
      const goldAmp = Math.exp(-0.5 * (distGold / 1.5) ** 2) * 0.92;
      const ironAmp = Math.exp(-0.5 * (distIron / 1.1) ** 2) * 0.84;
      const isIron = ironAmp > goldAmp && ironAmp > 0.2;
      const peak = Math.max(0.08, goldAmp, ironAmp);
      const synth = synthesizeLorenzChannels(isIron ? 'iron_trash' : goldAmp > 0.45 ? 'gold_cache' : 'silver_copper', peak);
      const line = `${x.toFixed(1)},${y.toFixed(1)},${synth.channels.map((v) => v.toFixed(3)).join(',')},${synth.feRatio.toFixed(2)},0.22`;
      this.ingestChunk(line + '\n');
      if (idx >= 48) {
        this.stopLorenzSimulatorStream();
        this.callbacks.onLog('✓ اكتملت دورة مسح Lorenz Z2 الحية (49 نقطة).');
      }
    }, 280);
  }

  stopLorenzSimulatorStream(): void {
    if (this.simLorenzTimer !== null) {
      window.clearInterval(this.simLorenzTimer);
      this.simLorenzTimer = null;
    }
  }

  simulateTop4GprStream(model: 'pulseEKKO' | 'GSSI_DF' | 'MALA_RTA' | 'ImpulseRadar'): void {
    this.disconnect();
    this.mode = 'simulator';
    this.deviceName = `${model} Live Sim`;
    this.callbacks.onStatusChange('simulator', this.deviceName);
    this.callbacks.onLog(`✓ تفعيل محاكي ${model} الحي مع RTK-GNSS ($GNGGA/$GNGST)...`);
    this.ingestChunk('$GNGGA,123519,3331.9260,N,00735.0640,W,4,14,0.6,142.3,M,46.9,M,,*47\n');
    this.ingestChunk('$GNGST,123519,0.01,0.01,0.01,0.0,0.012,0.011,0.018*52\n');
    this.callbacks.onLog(`✓ ${model}: تم التثبيت RTK FIX (دقة أفقية ~1.6 سم) وجاهز لتلقي مسحات B-Scan.`);
  }

  async sendCommand(cmd: string): Promise<void> {
    const clean = cmd.trim();
    this.callbacks.onLog(`→ ${clean}`);

    if (this.mode === 'simulator') {
      this.simulateResponse(clean);
      return;
    }

    const payload = new TextEncoder().encode(clean + '\n');
    if (this.mode === 'ble' && this.bleTxChar) {
      await this.bleTxChar.writeValue(payload);
    } else if (this.mode === 'serial' && this.serialPort?.writable) {
      const writer = this.serialPort.writable.getWriter();
      try {
        await writer.write(payload);
      } finally {
        writer.releaseLock();
      }
    } else if (this.mode === 'websocket' && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(clean + '\n');
    } else {
      throw new Error('لا يوجد جهاز متصل حالياً.');
    }
  }

  async triggerScan(
    x: number,
    y: number,
    spacingA: number,
    arrayType: ERTArrayType = 'wenner',
    cycles = 4
  ): Promise<void> {
    await this.sendCommand(`SCAN,${x.toFixed(2)},${y.toFixed(2)},${spacingA.toFixed(2)},${arrayType},${cycles}`);
  }

  async checkContact(): Promise<void> {
    await this.sendCommand('CHECK_CONTACT');
  }

  async disconnect(): Promise<void> {
    this.stopLorenzSimulatorStream();
    try {
      if (this.ws) {
        this.ws.close();
        this.ws = null;
      }
      if (this.serialReader) {
        await this.serialReader.cancel();
        this.serialReader = null;
      }
      if (this.serialPort) {
        await this.serialPort.close();
        this.serialPort = null;
      }
      const ble = this.bleDevice as { gatt?: { disconnect?: () => void } } | null;
      ble?.gatt?.disconnect?.();
      this.bleDevice = null;
      this.bleTxChar = null;
    } catch {
      // ignore close errors
    }
    this.mode = 'disconnected';
    this.deviceName = '';
    this.callbacks.onStatusChange('disconnected', '');
  }

  private ingestChunk(chunk: string): void {
    this.textBuffer += chunk;
    const lines = this.textBuffer.split(/\r?\n/);
    this.textBuffer = lines.pop() ?? '';
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      this.callbacks.onLog(`← ${line}`);
      // 1) NMEA GPS sentences from Lorenz Z2 / GNSS receiver
      if (line.startsWith('$')) {
        const fix = parseNmeaSentence(line);
        if (fix) this.callbacks.onGpsFix?.(fix);
        continue;
      }
      // 2) JSON ERT reading from ESP32 ERT Pro OR Wireless Minelab Audio Bridge
      if (line.startsWith('{')) {
        try {
          const o = JSON.parse(line);
          if (o.type === 'minelab_audio' && typeof o.anomaly === 'number') {
            this.callbacks.onMinelabTelemetry?.({
              rmsDb: Number(o.rms_db ?? -32),
              deltaDb: Number(o.delta_db ?? 0),
              pitchHz: Number(o.pitch_hz ?? 0),
              deltaHz: Number(o.delta_hz ?? 0),
              anomaly: Number(o.anomaly ?? 0),
              peak: Number(o.peak ?? 0),
              clip: Boolean(o.clip)
            });
            continue;
          }
          if (typeof o.rho === 'number') {
            const arr = (['wenner', 'schlumberger', 'dipole_dipole', 'gradient'].includes(o.array)
              ? o.array
              : 'wenner') as ERTArrayType;
            const a = Number(o.a ?? 2.0);
            this.callbacks.onReading({
              x: Number(o.x ?? 0),
              y: Number(o.y ?? 0),
              a,
              arrayType: arr,
              rhoApparent: Number(o.rho),
              depthEst: Number(o.depth ?? estimateEffectiveDepth(arr, a)),
              voltageV: Number(o.V ?? 0.25),
              currentMa: Number(o.I ?? 24),
              spMv: Number(o.sp_mv ?? 0),
              ipChargeability: Number(o.ip_mvv ?? 0),
              contactOhm: Number(o.contact_ohm ?? 420),
              snrPct: Number(o.snr ?? 95),
              batteryV: Number(o.batt ?? 12.6),
              timestamp: Date.now()
            });
          }
        } catch {
          // ignore non-JSON debug line
        }
        continue;
      }
      // 3) Live CSV/TSV 6-channel Lorenz Deepmax Z2 line: X,Y,CH1..CH6,FE,GB
      const cols = line.split(/[,;\t]+/).map((s) => parseFloat(s.trim()));
      if (cols.length >= 8 && cols.slice(0, 8).every((n) => !Number.isNaN(n))) {
        this.callbacks.onLorenzSample?.({
          x: cols[0],
          y: cols[1],
          ch1: Math.max(0, cols[2]),
          ch2: Math.max(0, cols[3]),
          ch3: Math.max(0, cols[4]),
          ch4: Math.max(0, cols[5]),
          ch5: Math.max(0, cols[6]),
          ch6: Math.max(0, cols[7]),
          feRatio: cols[8] !== undefined && !Number.isNaN(cols[8]) ? Math.min(1, Math.max(0, cols[8] > 1 ? cols[8] / 100 : cols[8])) : 0.15,
          groundBalance: cols[9] !== undefined && !Number.isNaN(cols[9]) ? cols[9] : 0.22,
          timestamp: Date.now()
        });
      }
    }
  }

  private simulateResponse(cmd: string): void {
    if (cmd.startsWith('CHECK_CONTACT')) {
      setTimeout(() => {
        const ohm = 320 + Math.round(Math.random() * 280);
        this.ingestChunk(`{"type":"contact","contact_ohm":${ohm},"batt":12.6,"status":"GOOD"}\n`);
      }, 280);
      return;
    }

    if (cmd.startsWith('SCAN')) {
      const p = cmd.split(',');
      const x = parseFloat(p[1] ?? '5');
      const y = parseFloat(p[2] ?? '5');
      const a = parseFloat(p[3] ?? '4');
      const arr = (p[4] as ERTArrayType) || 'wenner';

      setTimeout(() => {
        // Synthetic subsurface chamber centered around (5, 5)
        const distChamber = Math.hypot(x - 5.0, y - 5.0);
        const voidBoost = Math.exp(-0.5 * (distChamber / 1.8) ** 2) * 1450;
        const distWater = Math.hypot(x - 2.0, y - 7.5);
        const waterDip = Math.exp(-0.5 * (distWater / 1.6) ** 2) * 95;
        const noise = (Math.random() - 0.5) * 28;
        const rho = Math.max(18, 125 + voidBoost - waterDip + noise);
        const ip = distChamber < 2.1 ? 14 + Math.random() * 12 : 3 + Math.random() * 4;
        const currentMa = 26 + (Math.random() - 0.5) * 2;
        const K = 2 * Math.PI * a;
        const V = (rho * (currentMa / 1000)) / K;
        const json = JSON.stringify({
          x, y, a, array: arr,
          rho: Number(rho.toFixed(2)),
          depth: Number(estimateEffectiveDepth(arr, a).toFixed(2)),
          V: Number(V.toFixed(4)),
          I: Number(currentMa.toFixed(2)),
          sp_mv: Number(((Math.random() - 0.5) * 6).toFixed(2)),
          ip_mvv: Number(ip.toFixed(2)),
          contact_ohm: 380 + Math.round(Math.random() * 200),
          snr: Number((93 + Math.random() * 5).toFixed(1)),
          batt: 12.5
        });
        this.ingestChunk(json + '\n');
      }, 420);
    }
  }
}
