import SwiftUI

/// A timeline entry that can stand in, greyed out, for data it could not read.
protocol RedactableEntry {
    var isUnavailable: Bool { get set }
}

extension RedactableEntry {
    /// This entry greyed out, so its sample values never read as real.
    var markedUnavailable: Self {
        var entry = self
        entry.isUnavailable = true
        return entry
    }

    /// The entry read from real data, or the sample greyed out when there is none.
    /// The gallery takes this too, so it never shows the sample's numbers as the user's own.
    static func real(_ entry: Self?, orUnavailable sample: Self) -> Self {
        entry ?? sample.markedUnavailable
    }
}

extension View {
    /// Greys out an entry with no real data and hides it from VoiceOver.
    func unavailable(_ isUnavailable: Bool) -> some View {
        redacted(reason: isUnavailable ? .placeholder : [])
            .accessibilityHidden(isUnavailable)
    }
}
