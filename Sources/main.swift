// Stillroom — native macOS shell.
// Hosts the Web Audio music engine in a WKWebView and handles the things a
// web page can't: a real menu bar, keeping playback alive in the background,
// and saving recordings to disk.

import Cocoa
import WebKit
import UniformTypeIdentifiers

final class AppDelegate: NSObject, NSApplicationDelegate, WKScriptMessageHandler {
    var window: NSWindow!
    var webView: WKWebView!
    var activity: NSObjectProtocol?

    // recording
    var recHandle: FileHandle?
    var recURL: URL?
    var recBytes: UInt32 = 0
    var recRate: UInt32 = 44100

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()

        let config = WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = []
        if #available(macOS 14.0, *) {
            config.preferences.inactiveSchedulingPolicy = .none
        }
        config.userContentController.add(self, name: "native")

        webView = WKWebView(frame: .zero, configuration: config)
        webView.setValue(false, forKey: "drawsBackground")

        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1180, height: 760),
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered, defer: false)
        window.title = "Stillroom"
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.minSize = NSSize(width: 860, height: 620)
        window.backgroundColor = NSColor(red: 0.078, green: 0.067, blue: 0.055, alpha: 1)
        window.appearance = NSAppearance(named: .darkAqua)
        window.contentView = webView
        window.center()
        window.setFrameAutosaveName("StillroomMain")
        window.makeKeyAndOrderFront(nil)

        let dir = Bundle.main.resourceURL!.appendingPathComponent("web")
        webView.loadFileURL(dir.appendingPathComponent("index.html"), allowingReadAccessTo: dir)
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    // MARK: menu

    func buildMenu() {
        let main = NSMenu()

        let appItem = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "About Stillroom", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Hide Stillroom", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Quit Stillroom", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu
        main.addItem(appItem)

        let editItem = NSMenuItem()
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = editMenu
        main.addItem(editItem)

        let playItem = NSMenuItem()
        let playMenu = NSMenu(title: "Music")
        playMenu.addItem(withTitle: "Play / Pause", action: #selector(togglePlay), keyEquivalent: "p")
        playMenu.addItem(withTitle: "New Piece", action: #selector(newPiece), keyEquivalent: "n")
        playMenu.addItem(withTitle: "Start / Stop Recording", action: #selector(toggleRecord), keyEquivalent: "r")
        playItem.submenu = playMenu
        main.addItem(playItem)

        let winItem = NSMenuItem()
        let winMenu = NSMenu(title: "Window")
        winMenu.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        winMenu.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        winMenu.addItem(withTitle: "Enter Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f").keyEquivalentModifierMask = [.command, .control]
        winItem.submenu = winMenu
        main.addItem(winItem)
        NSApp.windowsMenu = winMenu

        NSApp.mainMenu = main
    }

    @objc func togglePlay() { webView.evaluateJavaScript("app.toggle()") }
    @objc func newPiece() { webView.evaluateJavaScript("app.newPiece()") }
    @objc func toggleRecord() { webView.evaluateJavaScript("app.toggleRecord()") }

    // MARK: messages from the page

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
        switch type {
        case "playing":
            let on = body["value"] as? Bool ?? false
            if on, activity == nil {
                activity = ProcessInfo.processInfo.beginActivity(options: [.userInitiatedAllowingIdleSystemSleep], reason: "Playing music")
            } else if !on, let a = activity {
                ProcessInfo.processInfo.endActivity(a)
                activity = nil
            }
        case "recStart":
            recRate = UInt32((body["rate"] as? NSNumber)?.intValue ?? 44100)
            startRecording()
        case "recChunk":
            if let s = body["data"] as? String, let d = Data(base64Encoded: s) {
                recHandle?.write(d)
                recBytes &+= UInt32(d.count)
            }
        case "recStop":
            finishRecording(name: body["name"] as? String ?? "Stillroom")
        default:
            break
        }
    }

    // MARK: recording

    func startRecording() {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("stillroom-\(UUID().uuidString).wav")
        FileManager.default.createFile(atPath: url.path, contents: wavHeader(dataBytes: 0))
        recURL = url
        recBytes = 0
        recHandle = try? FileHandle(forWritingTo: url)
        recHandle?.seekToEndOfFile()
    }

    func finishRecording(name: String) {
        guard let handle = recHandle, let url = recURL else { return }
        handle.seek(toFileOffset: 0)
        handle.write(wavHeader(dataBytes: recBytes))
        try? handle.close()
        recHandle = nil
        recURL = nil

        let panel = NSSavePanel()
        panel.allowedContentTypes = [.wav]
        let safe = name.replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: ":", with: "-")
        panel.nameFieldStringValue = "\(safe).wav"
        panel.directoryURL = FileManager.default.urls(for: .musicDirectory, in: .userDomainMask).first
        panel.beginSheetModal(for: window) { resp in
            if resp == .OK, let dest = panel.url {
                try? FileManager.default.removeItem(at: dest)
                do {
                    try FileManager.default.moveItem(at: url, to: dest)
                    NSWorkspace.shared.activateFileViewerSelecting([dest])
                } catch {
                    NSAlert(error: error).beginSheetModal(for: self.window)
                }
            } else {
                try? FileManager.default.removeItem(at: url)
            }
        }
    }

    func wavHeader(dataBytes: UInt32) -> Data {
        var d = Data()
        func u32(_ v: UInt32) { var x = v.littleEndian; d.append(Data(bytes: &x, count: 4)) }
        func u16(_ v: UInt16) { var x = v.littleEndian; d.append(Data(bytes: &x, count: 2)) }
        d.append(contentsOf: Array("RIFF".utf8)); u32(36 &+ dataBytes)
        d.append(contentsOf: Array("WAVE".utf8))
        d.append(contentsOf: Array("fmt ".utf8)); u32(16); u16(1); u16(2)
        u32(recRate); u32(recRate * 4); u16(4); u16(16)
        d.append(contentsOf: Array("data".utf8)); u32(dataBytes)
        return d
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
