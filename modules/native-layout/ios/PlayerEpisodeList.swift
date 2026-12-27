#if targetEnvironment(macCatalyst)
import ExpoModulesCore
import SwiftUI

private struct Episode: Record, Identifiable {
  @Field var id = ""
  @Field var title = ""
  @Field var metadata = ""
  @Field var overview: String?
  @Field var imageUrl: String?
}

final class PlayerEpisodeListProps: ExpoSwiftUI.ViewProps {
  @Field fileprivate var episodes: [Episode] = []
  @Field var showArtwork = false
  @Field var currentItemId: String?
  @Field var nowPlayingLabel = ""
  let onSelectEpisode = EventDispatcher()
}

/// Reuse native rows in the inspector or sheet instead of creating a React Native
/// host and sending visibility updates for every thumbnail.
struct PlayerEpisodeList: ExpoSwiftUI.View {
  @ObservedObject var props: PlayerEpisodeListProps
  @State private var artworkEnabled = false

  init(props: PlayerEpisodeListProps) {
    self.props = props
  }

  var body: some View {
    ScrollViewReader { scroll in
      List(props.episodes) { episode in
        let current = episode.id == props.currentItemId
        Button {
          if !current { props.onSelectEpisode(["id": episode.id]) }
        } label: {
          row(episode, current: current)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(current ? .isSelected : [])
        .accessibilityIdentifier("player-episode-\(episode.id)")
        .listRowBackground(Color.clear)
      }
      .listStyle(.plain)
      .scrollContentBackground(.hidden)
      .transaction { $0.animation = nil }
      .onAppear {
        positionCurrentEpisode(in: scroll)
      }
      .onChange(of: props.currentItemId) { _ in
        artworkEnabled = props.showArtwork
        positionCurrentEpisode(in: scroll)
      }
      .onChange(of: props.showArtwork) { visible in
        if visible { artworkEnabled = true }
      }
    }
  }

  private func positionCurrentEpisode(in scroll: ScrollViewProxy) {
    guard let current = props.currentItemId else { return }
    scroll.scrollTo(current, anchor: current == props.episodes.first?.id ? .top : .center)
  }

  private func row(_ episode: Episode, current: Bool) -> some View {
    HStack(spacing: 12) {
      // A pre-mounted list must not fetch thumbnails before its first use.
      let url = artworkEnabled || props.showArtwork
        ? episode.imageUrl.flatMap { URL(string: $0) } : nil
      AsyncImage(url: url) { image in
        image.resizable().scaledToFill()
      } placeholder: {
        Image(systemName: "film").foregroundStyle(.tertiary)
      }
      .frame(width: 112, height: 63)
      .background(.quaternary)
      .clipShape(RoundedRectangle(cornerRadius: 10))
      .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 3) {
        Text(episode.title).font(.headline).lineLimit(2)
        if !episode.metadata.isEmpty {
          Text(episode.metadata).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
        }
        if let overview = episode.overview {
          Text(overview).font(.caption).foregroundStyle(.secondary).lineLimit(1)
        }
      }
      Spacer(minLength: 0)
      if current {
        Image(systemName: "speaker.wave.2.fill")
          .foregroundStyle(.tint)
          .accessibilityLabel(props.nowPlayingLabel)
      } else {
        Image(systemName: "chevron.forward").foregroundStyle(.secondary).accessibilityHidden(true)
      }
    }
    .frame(maxWidth: .infinity, minHeight: 76, alignment: .leading)
    .contentShape(Rectangle())
  }
}
#endif
