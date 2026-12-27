#if targetEnvironment(macCatalyst)
import ExpoModulesCore
import SwiftUI

private struct PlayerPanelItem: Record, Identifiable {
  @Field var id = ""
  @Field var title = ""
  @Field var subtitle: String?
  @Field var overview: String?
  @Field var imageUrl: String?
  @Field var selected = false
  @Field var disabled = false
  @Field var disclosure = false
}

final class PlayerPanelListProps: ExpoSwiftUI.ViewProps {
  @Field fileprivate var items: [PlayerPanelItem] = []
  @Field var nowPlayingLabel: String?
  let onSelect = EventDispatcher()
}

/// A single SwiftUI list lets Catalyst reuse rows without creating a React Native
/// host and scheduling a JS visibility update for each episode thumbnail.
struct PlayerPanelList: ExpoSwiftUI.View {
  @ObservedObject var props: PlayerPanelListProps

  init(props: PlayerPanelListProps) {
    self.props = props
  }

  var body: some View {
    ScrollViewReader { scroll in
      List(props.items) { item in
        Button {
          props.onSelect(["id": item.id])
        } label: {
          row(item)
        }
        .buttonStyle(.plain)
        .disabled(item.disabled)
        .accessibilityAddTraits(item.selected ? .isSelected : [])
        .accessibilityIdentifier(isEpisodeList ? "player-episode-\(item.id)" : item.id)
        .listRowBackground(Color.clear)
      }
      .listStyle(.plain)
      .scrollContentBackground(.hidden)
      .transaction { $0.animation = nil }
      .onAppear { positionList(scroll) }
      .onChange(of: firstRow) { _ in positionList(scroll) }
    }
  }

  private var isEpisodeList: Bool { props.nowPlayingLabel != nil }

  private var firstRow: String? {
    isEpisodeList ? props.items.first(where: { $0.selected })?.id : props.items.first?.id
  }

  private func positionList(_ scroll: ScrollViewProxy) {
    guard let firstRow else { return }
    scroll.scrollTo(firstRow, anchor: isEpisodeList ? .center : .top)
  }

  private func row(_ item: PlayerPanelItem) -> some View {
    HStack(spacing: 12) {
      if isEpisodeList {
        AsyncImage(url: item.imageUrl.flatMap { URL(string: $0) }) { image in
          image.resizable().scaledToFill()
        } placeholder: {
          Image(systemName: "film").foregroundStyle(.tertiary)
        }
        .frame(width: 112, height: 63)
        .background(.quaternary)
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .accessibilityHidden(true)
      }
      VStack(alignment: .leading, spacing: 3) {
        Text(item.title).font(isEpisodeList ? .headline : .body).lineLimit(2)
        if let subtitle = item.subtitle {
          Text(subtitle).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
        }
        if let overview = item.overview {
          Text(overview).font(.caption).foregroundStyle(.secondary).lineLimit(1)
        }
      }
      Spacer(minLength: 0)
      if item.selected {
        if let label = props.nowPlayingLabel {
          Image(systemName: "speaker.wave.2.fill").foregroundStyle(.tint).accessibilityLabel(label)
        } else {
          Image(systemName: "checkmark").foregroundStyle(.tint).accessibilityHidden(true)
        }
      } else if item.disclosure {
        Image(systemName: "chevron.forward").foregroundStyle(.secondary).accessibilityHidden(true)
      }
    }
    .frame(maxWidth: .infinity, minHeight: isEpisodeList ? 76 : 28, alignment: .leading)
    .contentShape(Rectangle())
  }
}
#endif
