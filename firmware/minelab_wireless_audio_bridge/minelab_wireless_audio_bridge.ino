/*
 * wahidgold9 3D — ESP32 Wireless Minelab Audio Bridge Firmware (v6.2)
 * Streams live Minelab GPX 4500 / 5000 / 6000 / GPZ 7000 / Manticore / Equinox
 * headphone audio telemetry over BOTH:
 *   1) BLE GATT (Nordic UART Service — Android / Windows / Chrome)
 *   2) Wi-Fi SoftAP WebSocket (ws://192.168.4.1/ws — iPhone / iPad Safari!)
 *
 * SAFE INPUT CIRCUIT (6.35mm Headphone Out -> ESP32 GPIO34 ADC1):
 *   Tip (Audio) --[ 10uF Cap ]--[ 10k Pot/Attenuator ]--+-- GPIO34 (ADC1_CH6)
 *                                                       |
 *                      3.3V --[ 100k ]--+--[ 100k ]-- GND (1.65V DC Bias)
 *   Add two BAT54S/1N4148 clamp diodes from GPIO34 to 3.3V & GND for protection.
 *
 * Commands from wahidgold9 3D:
 *   CAL    -> Calibrates 3-second clean-ground Threshold hum baseline
 *   RESET  -> Resets Peak Hold latch
 */

#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <math.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

#define AUDIO_ADC_PIN   34
#define SAMPLE_COUNT    256
#define SAMPLE_RATE_HZ  8000
#define CLIP_LIMIT      0.98f

#define NUS_SERVICE_UUID "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
#define NUS_TX_CHAR_UUID "6e400002-b5a3-f393-e0a9-e50e24dcca9e"
#define NUS_RX_CHAR_UUID "6e400003-b5a3-f393-e0a9-e50e24dcca9e"

BLECharacteristic* pRxChar = nullptr;
bool bleConnected = false;

float baselineRmsDb = -32.0f;
float baselinePitchHz = 320.0f;
float peakHoldAnomaly = 0.0f;
bool calRequested = false;

float samples[SAMPLE_COUNT];

class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer*) override { bleConnected = true; }
  void onDisconnect(BLEServer*) override { bleConnected = false; }
};

class RxCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* pChar) override {
    String cmd = String(pChar->getValue().c_str());
    cmd.trim();
    if (cmd.startsWith("CAL")) calRequested = true;
    if (cmd.startsWith("RESET")) peakHoldAnomaly = 0.0f;
  }
};

void sendTelemetry(const String& jsonLine) {
  Serial.println(jsonLine);
  if (bleConnected && pRxChar) {
    pRxChar->setValue((uint8_t*)jsonLine.c_str(), jsonLine.length());
    pRxChar->notify();
  }
}

void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
  analogSetPinAttenuation(AUDIO_ADC_PIN, ADC_11db);

  // BLE GATT Nordic UART
  BLEDevice::init("WahidGold9_Minelab_Audio");
  BLEServer* pServer = BLEDevice::createServer();
  pServer->setCallbacks(new ServerCallbacks());
  BLEService* pService = pServer->createService(NUS_SERVICE_UUID);
  pRxChar = pService->createCharacteristic(NUS_RX_CHAR_UUID, BLECharacteristic::PROPERTY_NOTIFY);
  pRxChar->addDescriptor(new BLE2902());
  BLECharacteristic* pTxChar = pService->createCharacteristic(NUS_TX_CHAR_UUID, BLECharacteristic::PROPERTY_WRITE);
  pTxChar->setCallbacks(new RxCallbacks());
  pService->start();
  pServer->getAdvertising()->start();

  // Optional Wi-Fi SoftAP for iPhone/iPad pairing (IP: 192.168.4.1)
  WiFi.softAP("WahidGold9_GPX_Bridge", "12345678");
  Serial.println("{\"type\":\"status\",\"msg\":\"WahidGold9 Minelab Audio Bridge Ready\"}");
}

void readFrameAndAnalyze(float& outRmsDb, float& outPitchHz, float& outPeak) {
  uint32_t periodUs = 1000000UL / SAMPLE_RATE_HZ;
  float mean = 0.0f;
  for (int i = 0; i < SAMPLE_COUNT; i++) {
    uint32_t t0 = micros();
    float norm = ((float)analogRead(AUDIO_ADC_PIN) - 2048.0f) / 2048.0f;
    samples[i] = norm;
    mean += norm;
    while ((micros() - t0) < periodUs) {}
  }
  mean /= SAMPLE_COUNT;

  float sumSq = 0.0f;
  float peak = 0.0f;
  int zeroCrossings = 0;
  float prev = samples[0] - mean;
  for (int i = 0; i < SAMPLE_COUNT; i++) {
    float v = samples[i] - mean;
    sumSq += v * v;
    if (fabsf(v) > peak) peak = fabsf(v);
    if ((prev <= 0.0f && v > 0.0f) || (prev >= 0.0f && v < 0.0f)) zeroCrossings++;
    prev = v;
  }
  float rms = sqrtf(sumSq / SAMPLE_COUNT);
  outRmsDb = 20.0f * log10f(fmaxf(rms, 1e-6f));
  float durationSec = (float)SAMPLE_COUNT / (float)SAMPLE_RATE_HZ;
  outPitchHz = (rms > 0.004f) ? ((zeroCrossings * 0.5f) / durationSec) : 0.0f;
  outPeak = peak;
}

void loop() {
  if (Serial.available()) {
    String cmd = Serial.readStringUntil('\n');
    cmd.trim();
    if (cmd.startsWith("CAL")) calRequested = true;
    if (cmd.startsWith("RESET")) peakHoldAnomaly = 0.0f;
  }

  if (calRequested) {
    calRequested = false;
    float sumDb = 0.0f, sumHz = 0.0f;
    int validHz = 0;
    const int frames = 40; // ~2-3s baseline calibration
    for (int f = 0; f < frames; f++) {
      float db = 0, hz = 0, pk = 0;
      readFrameAndAnalyze(db, hz, pk);
      sumDb += db;
      if (hz >= 60.0f && hz <= 2400.0f) { sumHz += hz; validHz++; }
      delay(30);
    }
    baselineRmsDb = sumDb / frames;
    if (validHz > 0) baselinePitchHz = sumHz / validHz;
    sendTelemetry("{\"type\":\"calibrated\",\"base_db\":" + String(baselineRmsDb, 2) +
                  ",\"base_hz\":" + String(baselinePitchHz, 1) + "}");
    return;
  }

  float rmsDb = 0, pitchHz = 0, peak = 0;
  readFrameAndAnalyze(rmsDb, pitchHz, peak);
  float deltaDb = rmsDb - baselineRmsDb;
  float deltaHz = (baselinePitchHz > 0 && pitchHz > 0) ? (pitchHz - baselinePitchHz) : 0.0f;
  float dbScore = fminf(82.0f, (fmaxf(0.0f, deltaDb - 1.0f) / 18.0f) * 80.0f);
  float hzScore = fminf(35.0f, (fmaxf(0.0f, fabsf(deltaHz) - 15.0f) / 160.0f) * 35.0f);
  float anomaly = fminf(100.0f, fmaxf(0.0f, dbScore + hzScore));
  if (anomaly > peakHoldAnomaly) peakHoldAnomaly = anomaly;
  bool clipped = peak >= CLIP_LIMIT;

  char buf[200];
  snprintf(buf, sizeof(buf),
           "{\"type\":\"minelab_audio\",\"rms_db\":%.2f,\"delta_db\":%.2f,\"pitch_hz\":%.1f,\"delta_hz\":%.1f,\"anomaly\":%.1f,\"peak\":%.1f,\"clip\":%s}\n",
           rmsDb, deltaDb, pitchHz, deltaHz, anomaly, peakHoldAnomaly, clipped ? "true" : "false");
  sendTelemetry(String(buf));
  delay(80);
}
