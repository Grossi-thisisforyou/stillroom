// Draws the app icon: a warm felt-coloured square with three soft notes
// drifting across it. Usage: swift icon.swift <out.iconset>

import Cocoa

let out = CommandLine.arguments[1]
try? FileManager.default.createDirectory(atPath: out, withIntermediateDirectories: true)

func render(_ px: Int) -> Data {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8,
                               samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                               colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let s = CGFloat(px)
    let inset = s * 0.09
    let rect = NSRect(x: inset, y: inset, width: s - inset * 2, height: s - inset * 2)
    let path = NSBezierPath(roundedRect: rect, xRadius: s * 0.19, yRadius: s * 0.19)
    NSGradient(colors: [NSColor(red: 0.16, green: 0.13, blue: 0.10, alpha: 1),
                        NSColor(red: 0.08, green: 0.067, blue: 0.055, alpha: 1)])!.draw(in: path, angle: -90)

    let lines: [(CGFloat, CGFloat, CGFloat, NSColor)] = [
        (0.62, 0.22, 0.70, NSColor(red: 0.94, green: 0.90, blue: 0.82, alpha: 1)),
        (0.47, 0.30, 0.58, NSColor(red: 0.89, green: 0.66, blue: 0.34, alpha: 1)),
        (0.34, 0.20, 0.50, NSColor(red: 0.62, green: 0.70, blue: 0.60, alpha: 1)),
    ]
    for (y, x0, x1, c) in lines {
        let yy = s * y
        let line = NSBezierPath()
        line.move(to: NSPoint(x: s * x0, y: yy))
        line.line(to: NSPoint(x: s * x1, y: yy))
        line.lineWidth = s * 0.022
        line.lineCapStyle = .round
        c.withAlphaComponent(0.45).setStroke()
        line.stroke()
        let r = s * 0.05
        NSGradient(colors: [c, c.withAlphaComponent(0)])!
            .draw(in: NSBezierPath(ovalIn: NSRect(x: s * x1 - r * 2, y: yy - r * 2, width: r * 4, height: r * 4)),
                  relativeCenterPosition: .zero)
        c.setFill()
        NSBezierPath(ovalIn: NSRect(x: s * x1 - r * 0.6, y: yy - r * 0.6, width: r * 1.2, height: r * 1.2)).fill()
    }
    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])!
}

for size in [16, 32, 128, 256, 512] {
    try! render(size).write(to: URL(fileURLWithPath: "\(out)/icon_\(size)x\(size).png"))
    try! render(size * 2).write(to: URL(fileURLWithPath: "\(out)/icon_\(size)x\(size)@2x.png"))
}
