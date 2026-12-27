#pragma once

#include "resource.h"

namespace winrt::Nekofin {
inline Microsoft::UI::WindowId mainId{};
void RegisterVideo(Microsoft::ReactNative::IReactPackageBuilder const &package);
}
