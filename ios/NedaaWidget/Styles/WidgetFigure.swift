import Foundation

/// A count as a large number over its words, or as one sentence.
struct WidgetFigure: Equatable {
    let figure: String?
    let caption: String
    /// The whole sentence, so VoiceOver reads the number with its words.
    let spoken: String

    /// From 3 up, `number` drawn large over the words when `sentence` starts
    /// with it; 1 and 2 show the sentence alone in every language.
    init(sentence: String, number: String, value: Int) {
        spoken = sentence
        if value > 2, sentence.hasPrefix(number + " ") {
            figure = number
            caption = String(sentence.dropFirst(number.count + 1))
        } else {
            figure = nil
            caption = sentence
        }
    }
}
