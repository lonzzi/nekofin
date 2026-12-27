#pragma once

#include "NativeModules.h"
#include <dpapi.h>
#include <vector>

#pragma comment(lib, "Advapi32.lib")
#pragma comment(lib, "Crypt32.lib")

namespace winrt::Nekofin {
// Keep all users and selections in one per-user DPAPI record. The registry
// never sees a plaintext token, even while a login is being replaced.
REACT_MODULE(NekofinAccountStore)
struct NekofinAccountStore {
  static constexpr auto key = L"Software\\NekoFin\\Accounts";
  static constexpr auto value = L"Sessions";

  struct LocalBlob {
    DATA_BLOB data{};
    ~LocalBlob() {
      if (data.pbData) {
        SecureZeroMemory(data.pbData, data.cbData);
        LocalFree(data.pbData);
      }
    }
  };

  REACT_METHOD(Read, L"read")
  void Read(Microsoft::ReactNative::ReactPromise<std::string> result) noexcept {
    try {
      DWORD size{};
      auto status = RegGetValueW(HKEY_CURRENT_USER, key, value, RRF_RT_REG_BINARY,
                                 nullptr, nullptr, &size);
      if (status == ERROR_FILE_NOT_FOUND || status == ERROR_PATH_NOT_FOUND) {
        result.Resolve("");
        return;
      }
      check_win32(status);
      if (!size) throw hresult_invalid_argument();
      std::vector<BYTE> bytes(size);
      check_win32(RegGetValueW(HKEY_CURRENT_USER, key, value, RRF_RT_REG_BINARY,
                               nullptr, bytes.data(), &size));
      DATA_BLOB encrypted{size, bytes.data()};
      LocalBlob plain;
      check_bool(CryptUnprotectData(&encrypted, nullptr, nullptr, nullptr, nullptr,
                                    CRYPTPROTECT_UI_FORBIDDEN, &plain.data));
      if (!plain.data.cbData) throw hresult_invalid_argument();
      result.Resolve(std::string(reinterpret_cast<char *>(plain.data.pbData), plain.data.cbData));
    } catch (...) {
      result.Reject("Cannot read the saved NekoFin accounts");
    }
  }

  // Commit each account change before returning to React. There is no queue
  // of pending writes to lose or reorder when the window closes.
  REACT_SYNC_METHOD(Write, L"write")
  bool Write(std::string snapshot) noexcept {
    if (snapshot.empty()) {
      auto status = RegDeleteKeyValueW(HKEY_CURRENT_USER, key, value);
      return status == ERROR_SUCCESS || status == ERROR_FILE_NOT_FOUND || status == ERROR_PATH_NOT_FOUND;
    }
    DATA_BLOB plain{static_cast<DWORD>(snapshot.size()), reinterpret_cast<BYTE *>(snapshot.data())};
    LocalBlob encrypted;
    auto ok = CryptProtectData(&plain, L"NekoFin", nullptr, nullptr, nullptr,
                               CRYPTPROTECT_UI_FORBIDDEN, &encrypted.data);
    SecureZeroMemory(snapshot.data(), snapshot.size());
    if (!ok) return false;
    return RegSetKeyValueW(HKEY_CURRENT_USER, key, value, REG_BINARY, encrypted.data.pbData,
                           encrypted.data.cbData) == ERROR_SUCCESS;
  }
};
} // namespace winrt::Nekofin
