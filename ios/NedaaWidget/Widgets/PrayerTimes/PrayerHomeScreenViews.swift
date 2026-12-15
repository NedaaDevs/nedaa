import SwiftUI
import WidgetKit

// MARK: - Ramadan Display Name Helper

/// Returns Ramadan-specific display name when applicable
func ramadanDisplayName(for prayerName: String, isRamadan: Bool, showLabels: Bool) -> String {
    guard isRamadan, showLabels else { return prayerName }
    switch prayerName.lowercased() {
    case "maghrib": return "iftar"
    default: return prayerName
    }
}
