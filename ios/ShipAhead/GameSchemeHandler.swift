import Foundation
import WebKit

/// Serves the game bundled under Resources/game and proxies /api/ requests to the
/// live rooms server, mirroring shouldInterceptRequest in the Android app.
final class GameSchemeHandler: NSObject, WKURLSchemeHandler {
    static let scheme = "shipahead"
    static let host = "shipahead.ashmaz.app"
    static let home = URL(string: "\(scheme)://\(host)/")!

    private let root = Bundle.main.resourceURL!.appendingPathComponent("game", isDirectory: true)
    private var running: [ObjectIdentifier: URLSessionDataTask] = [:]
    private let session: URLSession = {
        let config = URLSessionConfiguration.default
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.urlCache = nil
        config.timeoutIntervalForRequest = 90
        return URLSession(configuration: config)
    }()

    private static let mime: [String: String] = [
        "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8",
        "css": "text/css; charset=utf-8", "json": "application/json", "svg": "image/svg+xml",
        "png": "image/png", "webp": "image/webp", "jpg": "image/jpeg", "jpeg": "image/jpeg",
        "mp3": "audio/mpeg", "mp4": "video/mp4", "woff": "font/woff", "woff2": "font/woff2",
    ]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.host == Self.host else {
            return respond(task, status: 404, type: "text/plain", body: Data("Not Found".utf8))
        }
        if url.path.hasPrefix("/api/") { proxy(task, url) } else { serveFile(task, url) }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        running.removeValue(forKey: ObjectIdentifier(task))?.cancel()
    }

    // MARK: bundled files

    private func serveFile(_ task: WKURLSchemeTask, _ url: URL) {
        let path = url.path
        let asset = (path.isEmpty || path == "/") ? "index.html" : String(path.dropFirst())
        guard asset.range(of: "^[A-Za-z0-9_./-]+$", options: .regularExpression) != nil,
              !asset.contains(".."),
              let data = try? Data(contentsOf: root.appendingPathComponent(asset), options: .mappedIfSafe)
        else { return respond(task, status: 404, type: "text/plain", body: Data("Not Found".utf8)) }
        let type = Self.mime[(asset as NSString).pathExtension.lowercased()] ?? "application/octet-stream"

        // Media elements ask for byte ranges.
        if let range = task.request.value(forHTTPHeaderField: "Range"),
           let bounds = Self.parse(range: range, length: data.count) {
            let (start, end) = bounds
            let headers = [
                "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "no-store",
                "Content-Range": "bytes \(start)-\(end)/\(data.count)",
                "Content-Length": String(end - start + 1),
            ]
            let response = HTTPURLResponse(url: url, statusCode: 206, httpVersion: "HTTP/1.1", headerFields: headers)!
            task.didReceive(response)
            task.didReceive(data.subdata(in: start..<(end + 1)))
            task.didFinish()
            return
        }
        respond(task, status: 200, type: type, body: data, extra: ["Accept-Ranges": "bytes"])
    }

    private static func parse(range: String, length: Int) -> (Int, Int)? {
        guard length > 0, range.hasPrefix("bytes=") else { return nil }
        let parts = range.dropFirst(6).split(separator: "-", omittingEmptySubsequences: false)
        guard parts.count == 2 else { return nil }
        if parts[0].isEmpty {
            guard let suffix = Int(parts[1]), suffix > 0 else { return nil }
            return (max(0, length - suffix), length - 1)
        }
        guard let start = Int(parts[0]), start < length else { return nil }
        let end = parts[1].isEmpty ? length - 1 : min(Int(parts[1]) ?? length - 1, length - 1)
        return start <= end ? (start, end) : nil
    }

    private func respond(_ task: WKURLSchemeTask, status: Int, type: String, body: Data, extra: [String: String] = [:]) {
        var headers = ["Content-Type": type, "Content-Length": String(body.count), "Cache-Control": "no-store"]
        headers.merge(extra) { _, new in new }
        let response = HTTPURLResponse(url: task.request.url ?? Self.home, statusCode: status,
                                       httpVersion: "HTTP/1.1", headerFields: headers)!
        task.didReceive(response)
        task.didReceive(body)
        task.didFinish()
    }

    // MARK: online rooms

    private func proxy(_ task: WKURLSchemeTask, _ url: URL) {
        var parts = URLComponents(url: url, resolvingAgainstBaseURL: false)!
        parts.scheme = "https"
        guard let target = parts.url else {
            return respond(task, status: 400, type: "text/plain", body: Data())
        }
        var request = URLRequest(url: target)
        request.httpMethod = task.request.httpMethod ?? "GET"
        request.httpBody = task.request.httpBody ?? Self.read(task.request.httpBodyStream)
        for (name, value) in task.request.allHTTPHeaderFields ?? [:]
        where ["content-type", "authorization", "accept"].contains(name.lowercased()) {
            request.setValue(value, forHTTPHeaderField: name)
        }

        let key = ObjectIdentifier(task)
        let dataTask = session.dataTask(with: request) { [weak self] data, response, error in
            DispatchQueue.main.async {
                // A task WebKit already stopped must not be answered.
                guard let self, self.running.removeValue(forKey: key) != nil else { return }
                guard error == nil, let http = response as? HTTPURLResponse else {
                    return task.didFailWithError(error ?? URLError(.badServerResponse))
                }
                let body = data ?? Data()
                var headers: [String: String] = [:]
                for (name, value) in http.allHeaderFields {
                    guard let name = name as? String, let value = value as? String else { continue }
                    let lower = name.lowercased()
                    // URLSession already decoded the body.
                    if lower == "content-encoding" || lower == "content-length" || lower == "transfer-encoding" { continue }
                    headers[name] = value
                }
                headers["Content-Length"] = String(body.count)
                let reply = HTTPURLResponse(url: url, statusCode: http.statusCode,
                                            httpVersion: "HTTP/1.1", headerFields: headers)!
                task.didReceive(reply)
                task.didReceive(body)
                task.didFinish()
            }
        }
        running[key] = dataTask
        dataTask.resume()
    }

    private static func read(_ stream: InputStream?) -> Data? {
        guard let stream else { return nil }
        stream.open()
        defer { stream.close() }
        var data = Data()
        var buffer = [UInt8](repeating: 0, count: 16_384)
        while stream.hasBytesAvailable {
            let count = stream.read(&buffer, maxLength: buffer.count)
            if count <= 0 { break }
            data.append(buffer, count: count)
        }
        return data
    }
}
