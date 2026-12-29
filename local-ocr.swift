import Foundation
import ImageIO
import Vision

func fail(_ problem: String) -> Never {
    FileHandle.standardError.write(Data((problem + "\n").utf8))
    exit(1)
}

// The caller sends one photograph on stdin. Do not persist any student work.
let data = FileHandle.standardInput.readDataToEndOfFile()
guard !data.isEmpty,
      let source = CGImageSourceCreateWithData(data as CFData, nil),
      let type = CGImageSourceGetType(source) as String?,
      ["public.jpeg", "public.png"].contains(type),
      let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString:Any],
      let width = properties[kCGImagePropertyPixelWidth] as? Int,
      let height = properties[kCGImagePropertyPixelHeight] as? Int,
      width > 0, height > 0, width <= 40_000_000 / height else {
    fail("请提供一张清晰的 JPEG 或 PNG 题图，图片像素总量不超过四千万。")
}

func recognize(_ languages: [String]) throws -> [VNRecognizedTextObservation] {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = languages
    // Avoid converting point names and short variables into dictionary words.
    request.usesLanguageCorrection = false
    try VNImageRequestHandler(data: data, options: [:]).perform([request])
    return request.results ?? []
}

// Vision can mistake variable names for punctuation when prioritizing Chinese.
// Keep the original line order and only substitute matching Latin math lines.
func mathLine(_ s: String) -> Bool {
    return s.range(of: "[一-鿿]", options: .regularExpression) == nil &&
        s.rangeOfCharacter(from: CharacterSet(charactersIn: "=+−×÷∠≥≤<>√()（）²³")) != nil
}

func overlap(_ a: CGRect, _ b: CGRect) -> CGFloat {
    let clip = a.intersection(b)
    return clip.isNull ? 0 : clip.width * clip.height / (a.width * a.height + b.width * b.height - clip.width * clip.height)
}

do {
    let boxes = try recognize(["zh-Hans", "en-US"])
    let latin = boxes.contains { mathLine($0.topCandidates(1).first?.string ?? "") }
        ? (try? recognize(["en-US"])) ?? [] : []
    let lines = boxes.compactMap { observation -> String? in
        guard let line = observation.topCandidates(1).first else { return nil }
        let text = line.string.trimmingCharacters(in: .whitespacesAndNewlines)
        if mathLine(text), !text.contains("²"), !text.contains("³"),
           let sameRow = latin.first(where: { overlap(observation.boundingBox, $0.boundingBox) > 0.72 }),
           let candidate = sameRow.topCandidates(1).first,
           candidate.confidence >= line.confidence - 0.1, mathLine(candidate.string) {
            return candidate.string
        }
        return text.isEmpty ? nil : text
    }
    guard !lines.isEmpty else { fail("图片中没有识别到文字，请裁剪题目后重试。") }
    print(lines.joined(separator: "\n"))
} catch {
    fail("本机文字识别失败：" + error.localizedDescription)
}
