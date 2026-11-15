#include <fstream>
#include <iostream>
#include "companion_protocol_generated.h"

int main(int argc, char **argv) {
  if (argc != 2) return 2;
  std::ifstream input(argv[1]);
  ArduinoJson::JsonDocument fixtures;
  if (!input || deserializeJson(fixtures, input)) return 2;
  for (ArduinoJson::JsonObjectConst fixture : fixtures.as<ArduinoJson::JsonArrayConst>()) {
    const std::string state = fixture["state"];
    const auto session = state == "connected" ? companion_protocol::SessionState::CONNECTED :
      state == "pairing" ? companion_protocol::SessionState::PAIRING : companion_protocol::SessionState::AUTHENTICATING;
    const auto direction = std::string(fixture["direction"]) == "mac_to_panel" ?
      companion_protocol::Direction::MAC_TO_PANEL : companion_protocol::Direction::PANEL_TO_MAC;
    const auto decoded = companion_protocol::decode(fixture["message"].as<ArduinoJson::JsonObjectConst>(), direction, session);
    if (decoded.has_value() != fixture["valid"].as<bool>()) {
      std::cerr << fixture["name"].as<const char *>() << " failed\n";
      return 1;
    }
    if (decoded && std::string(fixture["name"].as<const char *>()) == "catalogue page") {
      const auto &items = std::get<companion_protocol::CataloguePage>(*decoded).items;
      if (items.size() != 2 || items[0].obsState || items[0].obsDetail || items[0].obsAvailable ||
          items[1].obsState != "take_ready" || items[1].obsDetail != "BRB" || items[1].obsAvailable != true) return 1;
    }
    if (decoded && std::string(fixture["name"].as<const char *>()) == "catalogue page with Apple Shortcuts colours") {
      const auto &items = std::get<companion_protocol::CataloguePage>(*decoded).items;
      if (items.size() != 2 || items[0].shortcutColor != 0xFF6363 || items[1].shortcutColor != 0) return 1;
    }
  }
  companion_protocol::ProviderUsage usage;
  usage.readings.push_back({"deepseek", "balance", "CNY", -105, 1700000000, 0});
  ArduinoJson::JsonDocument billing;
  companion_protocol::encode(billing.to<ArduinoJson::JsonObject>(), usage);
  const auto billing_roundtrip = companion_protocol::decode(billing.as<ArduinoJson::JsonObjectConst>(),
    companion_protocol::Direction::MAC_TO_PANEL, companion_protocol::SessionState::CONNECTED);
  if (!billing_roundtrip) return 1;
  const auto &billing_readings = std::get<companion_protocol::ProviderUsage>(*billing_roundtrip).readings;
  if (billing_readings.size() != 1 || billing_readings.front().amountMinor != -105) return 1;
  companion_protocol::SystemMetrics metrics;
  metrics.generation = 1;
  metrics.cpuUsagePercent = 10;
  metrics.memoryUsagePercent = 20;
  metrics.storageUsagePercent = 30;
  metrics.storageDevices.emplace();
  metrics.storageDevices->push_back({"external", "External drive", 42});
  ArduinoJson::JsonDocument storage;
  companion_protocol::encode(storage.to<ArduinoJson::JsonObject>(), metrics);
  const auto storageRoundtrip = companion_protocol::decode(storage.as<ArduinoJson::JsonObjectConst>(),
    companion_protocol::Direction::MAC_TO_PANEL, companion_protocol::SessionState::CONNECTED);
  if (!storageRoundtrip) return 1;
  const auto &devices = std::get<companion_protocol::SystemMetrics>(*storageRoundtrip).storageDevices;
  if (!devices || devices->size() != 1 || devices->front().usagePercent != 42) return 1;
  companion_protocol::ActionInvoke command;
  command.requestId = "quoted-request";
  command.kind = "action";
  command.actionId = "com.example.\\quoted\"app";
  ArduinoJson::JsonDocument encoded;
  companion_protocol::encode(encoded.to<ArduinoJson::JsonObject>(), command);
  std::string wire;
  serializeJson(encoded, wire);
  ArduinoJson::JsonDocument received;
  if (deserializeJson(received, wire)) return 1;
  const auto roundtrip = companion_protocol::decode(received.as<ArduinoJson::JsonObjectConst>(),
    companion_protocol::Direction::PANEL_TO_MAC, companion_protocol::SessionState::CONNECTED);
  if (!roundtrip || std::get<companion_protocol::ActionInvoke>(*roundtrip).actionId != command.actionId) return 1;
  std::cout << fixtures.size() << " shared Companion protocol fixtures passed\n";
}
