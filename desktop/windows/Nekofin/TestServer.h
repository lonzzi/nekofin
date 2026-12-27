#pragma once

#include "NativeModules.h"
#include <wincred.h>
#include <atomic>

#pragma comment(lib, "Advapi32.lib")

namespace winrt::Nekofin {
// Opt in per process. Never pass a password via command line or initial props.
inline bool testServer = false;
inline bool verifyPlayback = false;
inline bool verifyPackage = false;
inline bool previewPlayer = false;
inline bool verifyScreens = false;

inline void TestLog(std::string const &status) {
  if (!testServer) return;
  auto line = status + "\r\n";
  DWORD written;
  WriteFile(GetStdHandle(STD_OUTPUT_HANDLE), line.data(), static_cast<DWORD>(line.size()), &written, nullptr);
}

REACT_MODULE(NekofinTestServer)
struct NekofinTestServer {
  REACT_METHOD(Take, L"take")
  void Take(Microsoft::ReactNative::ReactPromise<Microsoft::ReactNative::JSValueObject> result) noexcept {
    static std::atomic_bool consumed{false};
    if (!testServer || consumed.exchange(true)) {
      result.Resolve({});
      return;
    }

    if (verifyPackage) {
      result.Resolve({{"verifyPackage", true}});
      return;
    }
    PCREDENTIALW credential{};
    if (!CredReadW(L"Nekofin/Test/Jellyfin", CRED_TYPE_GENERIC, 0, &credential)) {
      result.Reject("Missing Windows test credential");
      return;
    }
    try {
      if (!credential->Comment || !credential->UserName || !credential->CredentialBlob) {
        throw hresult_invalid_argument();
      }
      auto password = std::wstring_view(reinterpret_cast<const wchar_t *>(credential->CredentialBlob),
                                       credential->CredentialBlobSize / sizeof(wchar_t));
      wchar_t previewId[64]{};
      auto length = GetEnvironmentVariableW(L"NEKOFIN_PREVIEW_ITEM", previewId, ARRAYSIZE(previewId));
      std::string previewItem = (previewPlayer && length == 32) ? to_string(previewId) : "";
      result.Resolve({{"previewItem", previewItem}, {"address", to_string(credential->Comment)}, {"username", to_string(credential->UserName)},
                      {"password", to_string(password)}, {"probe", verifyPlayback}, {"preview", previewPlayer}, {"screens", verifyScreens}});
    } catch (...) {
      result.Reject("Invalid Windows test credential");
    }
    if (credential->CredentialBlob) SecureZeroMemory(credential->CredentialBlob, credential->CredentialBlobSize);
    CredFree(credential);
  }

  REACT_METHOD(Report, L"report")
  void Report(int32_t step) noexcept {
    switch (step) {
      case 1: TestLog("Authenticated"); break;
      case 2: TestLog("Library loaded"); break;
      case 3: TestLog("Stream negotiated"); break;
      case 4: TestLog("Playback verified"); break;
      case 5: TestLog("Aggregate home mounted"); break;
      case 6: TestLog("Remote image loaded"); break;
      case 7: TestLog("Navigation screen mounted"); break;
      case 8: TestLog("Servers mounted"); break;
      case 9: TestLog("Add server mounted"); break;
      case 10: TestLog("Search mounted"); break;
      case 11: TestLog("Favorites mounted"); break;
      case 12: TestLog("Library folder mounted"); break;
      case 13: TestLog("View all mounted"); break;
      case 14: TestLog("Movie mounted"); break;
      case 15: TestLog("Series mounted"); break;
      case 16: TestLog("Episode mounted"); break;
      case 17: TestLog("Screen checks completed"); break;
      case 18: TestLog("Server picker mounted without session"); break;
      case 19: TestLog("Native navigation event received in React"); break;
      case 20: TestLog("Account management mounted"); break;
      case 21: TestLog("Add account mounted"); break;
      case 22: TestLog("Settings mounted"); break;
      case 23: TestLog("Playback settings mounted"); break;
      case 24: TestLog("Audio settings mounted"); break;
      case 25: TestLog("Subtitle fonts mounted"); break;
      case 26: TestLog("Danmaku settings mounted"); break;
      case 27: TestLog("Danmaku sources mounted"); break;
      case 28: TestLog("Danmaku editor mounted"); break;
      case 29: TestLog("Cache settings mounted"); break;
      case 30: TestLog("About mounted"); break;
      case 31: TestLog("Server settings mounted"); break;
      case 32: TestLog("Carousel libraries mounted"); break;
      default: TestLog("Test failed"); break;
    }
  }
};
} // namespace winrt::Nekofin
