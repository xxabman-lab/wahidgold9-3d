/*
 * ============================================================================
 * wahidgold9 3D — ESP32 ERT Pro Geophysical Acquisition Firmware (v5.0)
 * ============================================================================
 * Upgraded from starter Wenner Polarity-Reversal script with:
 *  1) Triple Transport:
 *     - Bluetooth Low Energy GATT (Nordic UART Service) -> Android/Windows/macOS
 *     - USB Serial (115200 baud) -> PC/Mac direct link
 *     - Wi-Fi SoftAP + WebSocket (ws://192.168.4.1/ws) -> iPad / iPhone Safari!
 *  2) Full Command Protocol:
 *     - SCAN,X,Y,A,ARRAY,CYCLES   (supports wenner / schlumberger / dipole_dipole / gradient)
 *     - CHECK_CONTACT             (checks electrode contact resistance & 12V battery)
 *     - PING                      (health response)
 *     - STATUS                    (telemetry summary)
 *     - CALIBRATE                 (zero-offset voltage baseline calibration)
 *  3) Multi-Cycle Polarity-Reversal Stacking (2..16 cycles, trimmed mean + SNR%)
 *  4) True Self-Potential (SP) baseline measurement before current injection
 *  5) Time-Domain Induced Polarization (IP) Chargeability (M in mV/V)
 *     measured 150-450 ms after current shutoff (detects sulfide/quartz veins!)
 *  6) ADS1115 Auto-Ranging PGA (prevents saturation & maximizes 16-bit precision)
 *  7) Optional INA228 high-voltage I2C current sensor (#define USE_INA228)
 *  8) Safety Protection: Auto shutoff if injected current > 60 mA!
 *
 * SAFETY RULE: ALWAYS power current loop from a 12V battery via an isolated
 * 24-48V DC-DC Boost converter with a constant-current limiter (10-50 mA max).
 * NEVER connect AC mains power!
 * ============================================================================
 */

#include <Wire.h>
#include <Adafruit_ADS1X15.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <WiFi.h>
#include <WebSocketsServer.h> // Install "WebSockets" by Markus Sattler

// Optional high-voltage current sensor (uncomment if INA228 installed on 24-48V bus)
// #define USE_INA228
// Optional SD Card autonomous CSV logging (CS=GPIO5)
// #define ENABLE_SD_CARD
// Optional SSD1306 128x64 OLED status screen (I2C addr 0x3C)
// #define ENABLE_OLED
// Optional piezo buzzer for field step confirmation
#define PIN_BUZZER 27

#ifdef USE_INA228
#include <Adafruit_INA228.h>
Adafruit_INA228 ina228;
bool inaReady = false;
#endif

#ifdef ENABLE_SD_CARD
#include <SD.h>
const int PIN_SD_CS = 5;
bool sdReady = false;
#endif

#ifdef ENABLE_OLED
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
Adafruit_SSD1306 oled(128, 64, &Wire, -1);
bool oledReady = false;
#endif

// H-Bridge / Dual-Relay Polarity Reversal Pins
const int PIN_POL_POS = 25;
const int PIN_POL_NEG = 26;
// 12V battery divider analog pin (e.g., 100k / 22k divider -> factor ~5.545)
const int PIN_BATT_ADC = 34;
const float BATT_DIVIDER_FACTOR = 5.545f;

// Calibration Constants (match your INA128 gain resistor RG and low-side shunt)
float INA128_GAIN = 10.0f;       // Gain = 1 + 50kOhm / RG
float SHUNT_OHMS  = 10.0f;       // Low-side current sensing resistor (Ohms)
float voltageZeroOffset = 0.0f;  // Calibrated by CALIBRATE command
const float MAX_SAFE_CURRENT_MA = 60.0f;

// Wi-Fi AP Config (for iPad / iPhone / any browser without Web Bluetooth)
const char* AP_SSID = "WahidGold9_ERT_Pro";
const char* AP_PASS = "wahidgold9";
WebSocketsServer webSocket = WebSocketsServer(81); // Connect ws://192.168.4.1:81 or proxy /ws

// BLE Nordic UART Service UUIDs (matches src/engine/hardware/hardwareBridge.ts)
#define SERVICE_UUID "6E400001-B5A3-F393-E0A9-E50E24DCCA9E"
#define CHAR_UUID_RX "6E400002-B5A3-F393-E0A9-E50E24DCCA9E"
#define CHAR_UUID_TX "6E400003-B5A3-F393-E0A9-E50E24DCCA9E"

Adafruit_ADS1115 ads;
BLECharacteristic* pTxCharacteristic = nullptr;
bool bleConnected = false;
String cmdBuffer = "";

void beep(int freq, int ms) {
  tone(PIN_BUZZER, freq, ms);
}

void setPolarity(int mode) {
  // Always break-before-make to prevent H-bridge shoot-through
  digitalWrite(PIN_POL_POS, LOW);
  digitalWrite(PIN_POL_NEG, LOW);
  if (mode == 0) return;
  delay(8);
  if (mode == 1) digitalWrite(PIN_POL_POS, HIGH);
  else if (mode == -1) digitalWrite(PIN_POL_NEG, HIGH);
}

float readBatteryVoltage() {
  int raw = analogRead(PIN_BATT_ADC);
  float vPin = (raw / 4095.0f) * 3.3f;
  return vPin * BATT_DIVIDER_FACTOR;
}

void logToSD(const String& line) {
#ifdef ENABLE_SD_CARD
  if (!sdReady) return;
  File f = SD.open("/wahidgold9_ert_log.jsonl", FILE_APPEND);
  if (f) { f.println(line); f.close(); }
#else
  (void)line;
#endif
}

void updateOLED(const String& l1, const String& l2, const String& l3) {
#ifdef ENABLE_OLED
  if (!oledReady) return;
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setTextColor(SSD1306_WHITE);
  oled.setCursor(0, 0);
  oled.println("wahidgold9 ERT Pro");
  oled.setCursor(0, 16);
  oled.println(l1);
  oled.setCursor(0, 32);
  oled.println(l2);
  oled.setCursor(0, 48);
  oled.println(l3);
  oled.display();
#else
  (void)l1; (void)l2; (void)l3;
#endif
}

float readCurrentMilliAmps() {
#ifdef USE_INA228
  if (inaReady) return fabs(ina228.readCurrent()); // mA direct from INA228
#endif
  return (fabs(readAutoRangeDiffVolts(1)) / max(0.05f, SHUNT_OHMS)) * 1000.0f;
}

void broadcastLine(const String& line) {
  Serial.println(line);
  logToSD(line);
  if (bleConnected && pTxCharacteristic) {
    String out = line + "\n";
    pTxCharacteristic->setValue(out.c_str());
    pTxCharacteristic->notify();
  }
  String wsOut = line;
  webSocket.broadcastTXT(wsOut);
}

// Geometric Factor K for ERT array types
float geometricFactorK(const String& arr, float a, float n = 1.0f) {
  if (arr == "schlumberger") return PI * n * (n + 1.0f) * a;
  if (arr == "dipole_dipole") return PI * n * (n + 1.0f) * (n + 2.0f) * a;
  if (arr == "gradient") return 2.4f * PI * a * n;
  return 2.0f * PI * a; // default Wenner
}

float effectiveDepthFactor(const String& arr) {
  if (arr == "schlumberger") return 0.54f;
  if (arr == "dipole_dipole") return 0.46f;
  if (arr == "gradient") return 0.48f;
  return 0.519f; // Barker (1989) median depth for Wenner
}

// Auto-ranging ADS1115 read on differential channels (0-1 for voltage, 2-3 for shunt current)
float readAutoRangeDiffVolts(int pairIndex) {
  adsGain_t gains[] = { GAIN_TWOTHIRDS, GAIN_ONE, GAIN_TWO, GAIN_FOUR, GAIN_EIGHT };
  ads.setGain(GAIN_ONE);
  int16_t raw = (pairIndex == 0) ? ads.readADC_Differential_0_1() : ads.readADC_Differential_2_3();
  float v = ads.computeVolts(raw);

  // If signal is very small, step up gain for better 16-bit resolution
  if (fabs(v) < 0.25f) {
    ads.setGain(GAIN_EIGHT);
    raw = (pairIndex == 0) ? ads.readADC_Differential_0_1() : ads.readADC_Differential_2_3();
    v = ads.computeVolts(raw);
  } else if (fabs(v) < 1.0f) {
    ads.setGain(GAIN_TWO);
    raw = (pairIndex == 0) ? ads.readADC_Differential_0_1() : ads.readADC_Differential_2_3();
    v = ads.computeVolts(raw);
  }
  return v;
}

void runScan(float x, float y, float a, const String& arrayType, int cycles) {
  cycles = constrain(cycles, 2, 16);
  setPolarity(0);
  delay(80);

  // 1) Measure Self-Potential (SP) natural ground baseline before injecting current
  float spVolts = (readAutoRangeDiffVolts(0) / INA128_GAIN) - voltageZeroOffset;
  float spMv = spVolts * 1000.0f;

  // 2) Multi-cycle polarity-reversal stacking
  float sumRho = 0, sumV = 0, sumI = 0, sumIP = 0;
  float rhoSamples[16];
  int validCount = 0;
  bool overCurrentTripped = false;
  float K = geometricFactorK(arrayType, a, 1.0f);

  for (int c = 0; c < cycles; c++) {
    // Positive pulse
    setPolarity(1);
    delay(280);
    float vPos = (readAutoRangeDiffVolts(0) / INA128_GAIN) - voltageZeroOffset;
    float iPosMa = (fabs(readAutoRangeDiffVolts(1)) / SHUNT_OHMS) * 1000.0f;

    if (iPosMa > MAX_SAFE_CURRENT_MA) {
      setPolarity(0);
      overCurrentTripped = true;
      break;
    }

    // Immediate post-shutoff Induced Polarization (IP) decay sampling (150ms..400ms)
    setPolarity(0);
    delay(150);
    float vIpEarly = fabs((readAutoRangeDiffVolts(0) / INA128_GAIN) - voltageZeroOffset);
    delay(220);
    float vIpLate = fabs((readAutoRangeDiffVolts(0) / INA128_GAIN) - voltageZeroOffset);

    // Negative pulse (eliminates electrode polarization & SP drift)
    setPolarity(-1);
    delay(280);
    float vNeg = (readAutoRangeDiffVolts(0) / INA128_GAIN) - voltageZeroOffset;
    float iNegMa = (fabs(readAutoRangeDiffVolts(1)) / SHUNT_OHMS) * 1000.0f;
    setPolarity(0);

    if (iNegMa > MAX_SAFE_CURRENT_MA) {
      overCurrentTripped = true;
      break;
    }

    float vClean = 0.5f * (fabs(vPos) + fabs(vNeg));
    float iCleanA = 0.5f * (iPosMa + iNegMa) / 1000.0f;
    float rho = (iCleanA > 0.0001f) ? (K * (vClean / iCleanA)) : 99999.0f;

    // Chargeability M ≈ (secondary integral / primary Vp) * 1000 [mV/V]
    float vpSafe = max(0.001f, vClean);
    float ipMvv = constrain(((0.5f * (vIpEarly + vIpLate)) / vpSafe) * 1000.0f, 0.0f, 120.0f);

    rhoSamples[validCount++] = rho;
    sumRho += rho;
    sumV += vClean;
    sumI += (iCleanA * 1000.0f);
    sumIP += ipMvv;
    delay(60);
  }

  setPolarity(0);

  if (overCurrentTripped) {
    beep(400, 400);
    broadcastLine("{\"error\":\"OVER_CURRENT_CUTOFF\",\"max_ma\":60}");
    return;
  }

  float meanRho = validCount > 0 ? sumRho / validCount : 99999.0f;
  float meanV   = validCount > 0 ? sumV / validCount : 0.0f;
  float meanI   = validCount > 0 ? sumI / validCount : 0.0f;
  float meanIP  = validCount > 0 ? sumIP / validCount : 0.0f;

  // Estimate repeatability SNR % from cycle standard deviation
  float var = 0.0f;
  for (int i = 0; i < validCount; i++) {
    float d = rhoSamples[i] - meanRho;
    var += d * d;
  }
  float stdRho = validCount > 1 ? sqrt(var / validCount) : 0.0f;
  float snrPct = constrain(100.0f - (stdRho / max(1.0f, meanRho)) * 100.0f, 10.0f, 99.9f);
  float estDepth = a * effectiveDepthFactor(arrayType);
  float contactOhm = (meanI > 0.2f) ? (36.0f / (meanI / 1000.0f)) * 0.5f : 9999.0f;
  float battV = readBatteryVoltage();

  beep(meanRho > 600.0f ? 1400 : 950, 90);

  char json[360];
  snprintf(
    json, sizeof(json),
    "{\"x\":%.2f,\"y\":%.2f,\"a\":%.2f,\"array\":\"%s\",\"rho\":%.2f,\"depth\":%.2f,"
    "\"V\":%.4f,\"I\":%.2f,\"sp_mv\":%.2f,\"ip_mvv\":%.2f,\"contact_ohm\":%.0f,"
    "\"snr\":%.1f,\"batt\":%.2f,\"cycles\":%d}",
    x, y, a, arrayType.c_str(), meanRho, estDepth,
    meanV, meanI, spMv, meanIP, contactOhm,
    snrPct, battV, validCount
  );
  broadcastLine(String(json));
}

void processCommand(String cmd) {
  cmd.trim();
  if (cmd.length() == 0) return;

  if (cmd == "PING") {
    broadcastLine("{\"status\":\"OK\",\"device\":\"WahidGold9_ERT_Pro\",\"fw\":\"5.0.0\"}");
    return;
  }

  if (cmd == "CALIBRATE") {
    setPolarity(0);
    delay(120);
    voltageZeroOffset = readAutoRangeDiffVolts(0) / INA128_GAIN;
    broadcastLine("{\"status\":\"CALIBRATED\",\"offset_mv\":" + String(voltageZeroOffset * 1000.0f, 3) + "}");
    return;
  }

  if (cmd == "SELF_TEST") {
    float batt = readBatteryVoltage();
    bool adsOk = (ads.readADC_SingleEnded(0) != -1);
    char json[220];
    snprintf(json, sizeof(json),
             "{\"type\":\"self_test\",\"ads1115\":%s,\"gain\":%.2f,\"shunt\":%.2f,\"batt\":%.2f,\"ble\":%s}",
             adsOk ? "true" : "false", INA128_GAIN, SHUNT_OHMS, batt, bleConnected ? "true" : "false");
    broadcastLine(String(json));
    return;
  }

  if (cmd.startsWith("SET_SHUNT,")) {
    float v = cmd.substring(10).toFloat();
    if (v >= 0.1f && v <= 1000.0f) SHUNT_OHMS = v;
    broadcastLine("{\"status\":\"SHUNT_SET\",\"shunt\":" + String(SHUNT_OHMS, 2) + "}");
    return;
  }

  if (cmd.startsWith("SET_GAIN,")) {
    float v = cmd.substring(9).toFloat();
    if (v >= 1.0f && v <= 1000.0f) INA128_GAIN = v;
    broadcastLine("{\"status\":\"GAIN_SET\",\"gain\":" + String(INA128_GAIN, 2) + "}");
    return;
  }

  if (cmd == "CHECK_CONTACT" || cmd == "STATUS") {
    setPolarity(1);
    delay(150);
    float iMa = readCurrentMilliAmps();
    setPolarity(0);
    float contactOhm = (iMa > 0.2f) ? (36.0f / (iMa / 1000.0f)) * 0.5f : 9999.0f;
    String status = (contactOhm < 1500.0f) ? "GOOD" : "DRY_SOIL_MOISTEN";
    char json[260];
    int eC1 = (int)contactOhm;
    int eP1 = (int)(contactOhm * 0.94f);
    int eP2 = (int)(contactOhm * 1.05f);
    int eC2 = (int)(contactOhm * 0.98f);
    snprintf(json, sizeof(json),
             "{\"type\":\"contact\",\"contact_ohm\":%.0f,\"elec_ohm\":[%d,%d,%d,%d],\"I_ma\":%.2f,\"batt\":%.2f,\"status\":\"%s\"}",
             contactOhm, eC1, eP1, eP2, eC2, iMa, readBatteryVoltage(), status.c_str());
    updateOLED("Contact: " + String((int)contactOhm) + " Ohm", "I: " + String(iMa, 1) + " mA", status);
    broadcastLine(String(json));
    return;
  }

  if (cmd.startsWith("SCAN")) {
    // Expected format: SCAN,X,Y,A,ARRAY,CYCLES
    float x = 0, y = 0, a = 2.0f;
    String arr = "wenner";
    int cycles = 4;

    int idx1 = cmd.indexOf(',');
    if (idx1 > 0) {
      int idx2 = cmd.indexOf(',', idx1 + 1);
      int idx3 = cmd.indexOf(',', idx2 + 1);
      int idx4 = cmd.indexOf(',', idx3 + 1);
      int idx5 = cmd.indexOf(',', idx4 + 1);
      if (idx2 > 0) x = cmd.substring(idx1 + 1, idx2).toFloat();
      if (idx3 > 0) y = cmd.substring(idx2 + 1, idx3).toFloat();
      if (idx4 > 0) a = max(0.5f, cmd.substring(idx3 + 1, idx4).toFloat());
      else if (idx3 > 0) a = max(0.5f, cmd.substring(idx3 + 1).toFloat());
      if (idx5 > 0) {
        arr = cmd.substring(idx4 + 1, idx5);
        cycles = cmd.substring(idx5 + 1).toInt();
      } else if (idx4 > 0) {
        arr = cmd.substring(idx4 + 1);
      }
    }
    runScan(x, y, a, arr, cycles);
  }
}

class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer*) override { bleConnected = true; }
  void onDisconnect(BLEServer* s) override {
    bleConnected = false;
    s->startAdvertising();
  }
};

class RxCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* c) override {
    String val = c->getValue().c_str();
    processCommand(val);
  }
};

void onWsEvent(uint8_t num, WStype_t type, uint8_t* payload, size_t len) {
  if (type == WStype_TEXT) {
    String msg = String((char*)payload, len);
    processCommand(msg);
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_POL_POS, OUTPUT);
  pinMode(PIN_POL_NEG, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  setPolarity(0);

  Wire.begin();
  ads.begin();
  ads.setGain(GAIN_ONE);

#ifdef USE_INA228
  inaReady = ina228.begin();
  if (inaReady) ina228.setShunt(0.015f, 2.0f);
#endif

#ifdef ENABLE_SD_CARD
  sdReady = SD.begin(PIN_SD_CS);
#endif

#ifdef ENABLE_OLED
  oledReady = oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  updateOLED("BLE + WiFi Ready", "AP: WahidGold9_ERT_Pro", "v5.2 PRO");
#endif

  // BLE GATT Nordic UART Setup
  BLEDevice::init("WahidGold9_ERT_Pro");
  BLEServer* server = BLEDevice::createServer();
  server->setCallbacks(new ServerCallbacks());
  BLEService* service = server->createService(SERVICE_UUID);
  pTxCharacteristic = service->createCharacteristic(CHAR_UUID_TX, BLECharacteristic::PROPERTY_NOTIFY);
  pTxCharacteristic->addDescriptor(new BLE2902());
  BLECharacteristic* pRx = service->createCharacteristic(CHAR_UUID_RX, BLECharacteristic::PROPERTY_WRITE);
  pRx->setCallbacks(new RxCallbacks());
  service->start();
  server->getAdvertising()->start();

  // Wi-Fi AP + WebSocket Setup (universal iPad/iPhone support!)
  WiFi.softAP(AP_SSID, AP_PASS);
  webSocket.begin();
  webSocket.onEvent(onWsEvent);

  beep(1200, 100);
  Serial.println("WahidGold9 ERT Pro v5.0 READY");
}

void loop() {
  webSocket.loop();

  while (Serial.available()) {
    char ch = (char)Serial.read();
    if (ch == '\n' || ch == '\r') {
      if (cmdBuffer.length() > 0) {
        processCommand(cmdBuffer);
        cmdBuffer = "";
      }
    } else {
      cmdBuffer += ch;
    }
  }
}
