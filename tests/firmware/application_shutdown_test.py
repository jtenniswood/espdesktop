"""Exercise shutdown ordering for the Companion server and application owners."""
from pathlib import Path
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[2]
source = (root / 'components/espdesktop/espdesktop_app.cpp').read_text()
start = source.index('void EspDesktopApp::on_shutdown() {')
shutdown = source[start:source.index('\n}', start) + 2]
companion = (root / 'components/companion/companion.cpp').read_text()
start = companion.index('void CompanionService::on_shutdown() {')
companion_shutdown = companion[start:companion.index('\n}', start) + 2]

code = r'''
#include <atomic>
#include <cassert>
#include <functional>
#include <string>
#include <vector>
std::vector<std::string> events;
namespace esphome::artwork_image {
struct TransferObserver {
  static TransferObserver &instance() { static TransferObserver observer; return observer; }
  void set(std::function<void()> first, std::function<void()> second) {
    assert(!first && !second); events.push_back("observer cleared");
  }
};
}
namespace espdesktop {
namespace cards {
void set_card_runtime_registry_service(void *registry) {
  assert(!registry && events.back() == "observer cleared");
  events.push_back("registry cleared");
}
}
struct Transactions { void stop() { events.push_back("transactions stopped"); } };
struct Runtime { Transactions transactions; };
struct Scene {
  void stop() {
    assert(events.back() == "transactions stopped");
    events.push_back("scene stopped");
  }
};
struct CardAssets {
  void stop() { events.push_back("card images stopped"); }
};
struct Core {
  void stop() {
    assert(events.back() == "registry cleared");
    events.push_back("core stopped");
  }
};
struct EspDesktopApp {
  bool shutting_down_{false}; Runtime *native_configuration_runtime_{nullptr};
  Scene *application_scene_{nullptr}; CardAssets card_assets_; Core core_;
  void on_shutdown();
};
''' + shutdown + r'''
}
namespace esphome::companion {
using esp_err_t = int;
constexpr esp_err_t ESP_OK = 0;
constexpr auto TAG = "companion";
const char *esp_err_to_name(esp_err_t) { return "stop failed"; }
void ESP_LOGW(const char *, const char *, const char *) { events.push_back("stop warning"); }
esp_err_t stop_result = ESP_OK;
esp_err_t httpd_ssl_stop(void *server) {
  assert(server && events.empty());
  events.push_back("HTTPS sessions closed");
  return stop_result;
}
struct CompanionService {
  void *server_{this};
  std::atomic<void *> server_task_{this};
  void on_shutdown();
};
''' + companion_shutdown + r'''
}
int main() {
  using namespace espdesktop;
  EspDesktopApp app; Runtime runtime; Scene scene;
  app.native_configuration_runtime_ = &runtime; app.application_scene_ = &scene;
  esphome::companion::CompanionService companion;
  companion.on_shutdown();
  assert(!companion.server_ && !companion.server_task_.load());
  companion.on_shutdown();
  app.on_shutdown();
  assert((events == std::vector<std::string>{"HTTPS sessions closed", "transactions stopped", "scene stopped",
    "card images stopped", "observer cleared", "registry cleared", "core stopped"}));
  app.on_shutdown(); assert(events.size() == 7);
  events.clear(); EspDesktopApp not_initialized;
  not_initialized.on_shutdown();
  assert((events == std::vector<std::string>{"card images stopped", "observer cleared", "registry cleared", "core stopped"}));
  events.clear();
  esphome::companion::CompanionService failed_stop;
  esphome::companion::stop_result = -1;
  failed_stop.on_shutdown();
  assert(failed_stop.server_ && failed_stop.server_task_.load());
  assert((events == std::vector<std::string>{"HTTPS sessions closed", "stop warning"}));
}
'''
with tempfile.TemporaryDirectory(prefix='application-shutdown-') as temporary:
    cpp = Path(temporary) / 'test.cpp'
    binary = Path(temporary) / 'test'
    cpp.write_text(code)
    subprocess.run([sys.argv[1] if len(sys.argv) > 1 else 'c++', '-std=c++17', '-Wall', '-Wextra',
                    '-Werror', str(cpp), '-o', str(binary)], check=True)
    subprocess.run([str(binary)], check=True)
print('Companion HTTPS sessions and UI services shut down before the application releases its state.')
