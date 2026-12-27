#pragma once

#include "NativeModules.h"
#include "TestServer.h"

namespace winrt::Nekofin {
namespace rn = Microsoft::ReactNative;
namespace composition = Microsoft::UI::Composition;

// The JS binding normalizes the Expo endpoints and stop colors to one numeric array.
struct GradientProps : implements<GradientProps, rn::IComponentProps> {
  std::vector<double> ramp;
  GradientProps(rn::IComponentProps const &previous) {
    if (previous) ramp = previous.as<GradientProps>()->ramp;
  }
  void SetProp(uint32_t, hstring const &name, rn::IJSValueReader const &reader) noexcept {
    if (name == L"ramp") rn::ReadValue(reader, ramp);
  }
};

struct ArtworkBrush : implements<ArtworkBrush, Windows::Foundation::IInspectable> {
  composition::SpriteVisual output;
  composition::CompositionLinearGradientBrush gradient;
  composition::SpriteVisual content{nullptr};
  composition::CompositionVisualSurface artwork{nullptr};
  composition::SpriteVisual alpha{nullptr};
  composition::CompositionVisualSurface mask{nullptr};

  ArtworkBrush(composition::Compositor const &compositor, bool masked)
      : output(compositor.CreateSpriteVisual()), gradient(compositor.CreateLinearGradientBrush()) {
    if (!masked) {
      output.Brush(gradient);
      return;
    }

    // Only the artwork subtree is masked. The title, badges and pagination
    // remain separate React siblings and retain their full opacity.
    content = compositor.CreateSpriteVisual();
    artwork = compositor.CreateVisualSurface();
    artwork.SourceVisual(content);
    alpha = compositor.CreateSpriteVisual();
    alpha.Brush(gradient);
    mask = compositor.CreateVisualSurface();
    mask.SourceVisual(alpha);
    auto brush = compositor.CreateMaskBrush();
    brush.Source(compositor.CreateSurfaceBrush(artwork));
    brush.Mask(compositor.CreateSurfaceBrush(mask));
    output.Brush(brush);
  }

  void Layout(rn::LayoutMetrics const &metrics) {
    if (!content || metrics.Frame.Width <= 0 || metrics.Frame.Height <= 0) return;
    auto scale = metrics.PointScaleFactor;
    Windows::Foundation::Numerics::float2 size{metrics.Frame.Width * scale, metrics.Frame.Height * scale};
    content.Size(size);
    artwork.SourceSize(size);
    alpha.Size(size);
    mask.SourceSize(size);
    if (verifyScreens)
      TestLog("Masked artwork " + std::to_string(int(metrics.Frame.Width)) + " x " +
              std::to_string(int(metrics.Frame.Height)) + " at y=" + std::to_string(int(metrics.Frame.Y)));
  }

  void Apply(std::vector<double> const &ramp) {
    if (ramp.size() < 8 || ramp.size() % 2) return;
    gradient.StartPoint({float(ramp[0]), float(ramp[1])});
    gradient.EndPoint({float(ramp[2]), float(ramp[3])});
    auto stops = gradient.ColorStops();
    stops.Clear();
    for (size_t i = 4; i < ramp.size(); i += 2) {
      auto argb = static_cast<uint32_t>(ramp[i + 1]);
      Windows::UI::Color color{uint8_t(argb >> 24), uint8_t(argb >> 16), uint8_t(argb >> 8), uint8_t(argb)};
      stops.Append(output.Compositor().CreateColorGradientStop(float(ramp[i]), color));
    }
    if (verifyScreens && content) TestLog("Header fade stops " + std::to_string(stops.Size()));
  }
};

inline void RegisterArtwork(rn::IReactPackageBuilder const &package) {
  for (bool masked : {false, true}) {
    package.as<rn::IReactPackageBuilderFabric>().AddViewComponent(
        masked ? L"NekofinHeaderMask" : L"NekofinGradient",
        [masked](rn::IReactViewComponentBuilder const &builder) {
          auto viewBuilder = builder.as<rn::Composition::IReactCompositionViewComponentBuilder>();
          // RNW applies the Yoga offset (e.g. a bottom-aligned scrim) when
          // positioning the outer visual as part of its NativeBorder feature.
          viewBuilder.SetViewFeatures(rn::Composition::ComponentViewFeatures::NativeBorder);
          builder.SetCreateProps(
              [](rn::ViewProps const &, rn::IComponentProps const &old) { return make<GradientProps>(old); });
          viewBuilder.SetViewComponentViewInitializer(
              [masked](rn::Composition::ViewComponentView const &view) {
                view.UserData(make<ArtworkBrush>(view.Compositor(), masked));
              });
          viewBuilder.SetCreateVisualHandler(
              [](rn::ComponentView const &view) { return view.UserData().as<ArtworkBrush>()->output; });
          builder.SetUpdatePropsHandler([](rn::ComponentView const &view, rn::IComponentProps const &props,
                                           rn::IComponentProps const &previous) {
            if (!props) return;
            auto current = props.as<GradientProps>();
            if (!previous || current->ramp != previous.as<GradientProps>()->ramp)
              view.UserData().as<ArtworkBrush>()->Apply(current->ramp);
          });
          if (masked) {
            viewBuilder.SetVisualToMountChildrenIntoHandler(
                [](rn::ComponentView const &view) { return view.UserData().as<ArtworkBrush>()->content; });
            viewBuilder.SetUpdateLayoutMetricsHandler(
                [](rn::ComponentView const &view, rn::LayoutMetrics const &metrics,
                   rn::LayoutMetrics const &) { view.UserData().as<ArtworkBrush>()->Layout(metrics); });
          }
        });
  }
}
}  // namespace winrt::Nekofin
