#pragma once

#include "resource.h"

namespace winrt::Nekofin {
inline Microsoft::UI::WindowId mainId{}, playerId{};
void RegisterVideo(Microsoft::ReactNative::IReactPackageBuilder const &package);
}
