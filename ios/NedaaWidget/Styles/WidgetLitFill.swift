/// When a lit shape shows its accent-soft fill.
enum WidgetLitFill {
    /// Full colour only: accented mode keeps the ring alone, as a lit row.
    case fullColorOnly
    /// Every rendering mode, as a button.
    case always

    func shows(accented: Bool) -> Bool {
        self == .always || !accented
    }
}
