import Foundation
import Network
import zlib

struct USBEditorWifiState: Codable {
    let enabled: Bool
}

struct USBEditorPanelIdentity: Decodable {
    private let ipAddress: String

    private enum CodingKeys: String, CodingKey {
        case ipAddress = "ip_address"
    }

    var localNetworkAddress: String? {
        Self.usableAddress(IPv4Address(ipAddress))
    }

    static func localNetworkAddress(fromWiFiReply reply: Data) -> String? {
        guard reply.count == 5, reply.first == 0 else { return nil }
        return usableAddress(IPv4Address(Data(reply.dropFirst())))
    }

    private static func usableAddress(_ address: IPv4Address?) -> String? {
        guard let address, address.rawValue.first != 127,
              ConnectionEndpointPolicy.isLocalHost(address.debugDescription) else { return nil }
        return address.debugDescription
    }
}

enum USBEditorError: LocalizedError {
    case disconnected, timedOut, invalidResponse, tooLarge, firmwareUpdateRequired
    case wifiSaveFailed, wifiSaveUnsupported, wifiSaveBusy

    var errorDescription: String? {
        switch self {
        case .disconnected: "Reconnect the display by USB to continue."
        case .timedOut: "The display did not respond. Check the USB cable and firmware."
        case .invalidResponse: "The display could not complete the editor request."
        case .tooLarge: "The display returned more data than the USB editor can handle."
        case .firmwareUpdateRequired: "Update this display’s firmware to open its editor over USB."
        case .wifiSaveFailed: "The display could not save its Wi-Fi setting."
        case .wifiSaveUnsupported: "Update this display’s firmware to save Wi-Fi settings over USB."
        case .wifiSaveBusy: "The display is still saving Wi-Fi. Try again shortly."
        }
    }
}

struct USBEditorRequest {
    static let wifiPath = "/companion/usb-wifi"

    let method: String
    let path: String
    let headers: [String: String]
    let body: Data

    init?(method: String, path: String, headers: [String: String] = [:], body: Data = Data()) {
        guard path.hasPrefix("/"), !path.hasPrefix("//"), path.utf8.count <= 4096,
              path.utf8.allSatisfy({ (33...126).contains($0) }), !path.contains("#"),
              !path.contains("\\"), body.count <= 512 * 1024 else { return nil }
        let route = String(path.split(separator: "?", maxSplits: 1)[0])
        if route == Self.wifiPath {
            guard path == route, body.count <= 64 else { return nil }
        }
        let imageRoot = "/api/card-images"
        let isImageRoute = route == imageRoot || route.hasPrefix(imageRoot + "/")
        switch method {
        case "GET":
            guard body.isEmpty, route != "/events", route != "/companion/pairing" || path == route else { return nil }
        case "POST" where isImageRoute, "DELETE" where isImageRoute:
            guard Self.allowsCardImageWrite(method: method, path: path, route: route,
                                            root: imageRoot, bodyCount: body.count) else { return nil }
        case "PUT":
            guard path == "/api/v1/config" else { return nil }
        case "POST":
            let allowed = ["/companion/page-preview", "/companion/focus-targets", Self.wifiPath,
                           "/api/v1/identity", "/api/v1/home-assistant",
                           "/button/Apply%20Configuration/press", "/button/apply_configuration/press"]
            let entity = route.split(separator: "/")
            let setting = entity.count == 3 && ["text", "number", "select", "switch"].contains(entity[0]) &&
                ["set", "turn_on", "turn_off"].contains(entity[2])
            let backlight = ["/light/Display%20Backlight/turn_on", "/light/display_backlight/turn_on"].contains(route)
            let clearPIN = path == "/api/v1/screensaver-pin" &&
                (try? JSONDecoder().decode(ScreensaverPIN.self, from: body)) == ScreensaverPIN(enabled: false, pin: "")
            guard (allowed.contains(route) && route == path) || setting || backlight || clearPIN else { return nil }
        default:
            return nil
        }
        var filtered: [String: String] = [:]
        for (name, value) in headers {
            let key = name.lowercased()
            let homeAssistantAction = route == "/api/v1/home-assistant" && key == "x-espdesktop-request" &&
                ["enable-esphome", "disable-esphome", "resync-buttons"].contains(value)
            guard (homeAssistantAction ||
                   ["content-type", "if-match", "x-panel-config-version", "x-espdesktop-epoch"].contains(key)),
                  value.utf8.count <= 256, value.utf8.allSatisfy({ (32...126).contains($0) }) else { continue }
            filtered[key] = value
        }
        self.method = method
        self.path = path
        self.headers = filtered
        self.body = body
    }

    private static func allowsCardImageWrite(method: String, path: String, route: String,
                                             root: String, bodyCount: Int) -> Bool {
        func isRestoreToken(_ value: Substring) -> Bool {
            value.utf8.count == 16 && value.utf8.allSatisfy { (48...57).contains($0) || (97...102).contains($0) }
        }
        func isImageID(_ value: Substring) -> Bool {
            !value.isEmpty && value.utf8.count <= 40 &&
                value.utf8.allSatisfy { $0 == 45 || (48...57).contains($0) || (97...122).contains($0) }
        }
        if route == root {
            let prefix = root + "?restore="
            return method == "POST" && bodyCount > 0 &&
                (path == root || (path.hasPrefix(prefix) && isRestoreToken(path.dropFirst(prefix.count))))
        }
        guard path == route else { return false }
        let fields = path.dropFirst(root.count + 1).split(separator: "/", omittingEmptySubsequences: false)
        if method == "DELETE" { return bodyCount == 0 && fields.count == 1 && isImageID(fields[0]) }
        if fields.count == 2 && fields[1] == "rename" { return bodyCount > 0 && isImageID(fields[0]) }
        guard bodyCount == 0, fields.first == "restore" else { return false }
        if fields.count == 2 { return fields[1] == "begin" }
        return fields.count == 3 && isRestoreToken(fields[1]) && (fields[2] == "commit" || fields[2] == "rollback")
    }

    private struct ScreensaverPIN: Decodable, Equatable {
        let enabled: Bool
        let pin: String
    }

    var wireBytes: Data {
        wireBytes(authorization: nil)
    }

    func wireBytes(authorization: String?) -> Data {
        var request = "\(method) \(path) HTTP/1.0\r\nHost: 127.0.0.1\r\nConnection: close\r\n"
        for (name, value) in headers { request += "\(name): \(value)\r\n" }
        if let authorization { request += "Authorization: \(authorization)\r\n" }
        if method != "GET" { request += "Content-Length: \(body.count)\r\n" }
        var wire = Data((request + "\r\n").utf8)
        wire.append(body)
        return wire
    }
}

struct USBEditorResponse {
    var status: Int
    var headers: [String: String]
    var body: Data

    enum InterruptedSave { case confirmed, retry, conflict }

    func decideInterruptedSave(_ request: USBEditorRequest) -> InterruptedSave {
        guard status == 200, let generation = headers["etag"],
              request.headers["x-panel-config-version"].map({ headers["x-panel-config-version"] == $0 }) ?? true
        else { return .conflict }
        if body == request.body { return .confirmed }
        return generation == request.headers["if-match"] ? .retry : .conflict
    }

    static let maximumBytes = 8 * 1024 * 1024
    private static let blankLine = Data("\r\n\r\n".utf8)
    private static let newLine = Data("\r\n".utf8)

    static func parse(_ bytes: Data, ended: Bool) throws -> Self? {
        guard let separator = bytes.range(of: blankLine) else {
            if bytes.count > 16_384 || ended { throw USBEditorError.invalidResponse }
            return nil
        }
        guard let text = String(data: bytes.prefix(separator.lowerBound), encoding: .utf8),
              let first = text.components(separatedBy: "\r\n").first,
              first.hasPrefix("HTTP/"), let status = first.split(separator: " ").dropFirst().first.flatMap({ Int($0) }),
              (200...599).contains(status) else { throw USBEditorError.invalidResponse }
        var headers: [String: String] = [:]
        for line in text.components(separatedBy: "\r\n").dropFirst() {
            guard let split = line.firstIndex(of: ":") else { throw USBEditorError.invalidResponse }
            headers[line[..<split].lowercased()] = line[line.index(after: split)...].trimmingCharacters(in: .whitespaces)
        }
        var body = Data(bytes[separator.upperBound...])
        if status == 204 || status == 304 {
            body = Data()
        } else if headers["transfer-encoding"]?.lowercased() == "chunked" {
            if ended {
                body = try decodeChunks(body)
            } else {
                guard body.suffix(5) == Data("0\r\n\r\n".utf8),
                      let decoded = try? decodeChunks(body) else { return nil }
                body = decoded
            }
        } else if let size = headers["content-length"].flatMap(Int.init) {
            guard size >= 0 && size <= maximumBytes else { throw USBEditorError.tooLarge }
            if body.count < size {
                if ended { throw USBEditorError.invalidResponse }
                return nil
            }
            body = Data(body.prefix(size))
        } else if !ended {
            return nil
        }
        if headers.removeValue(forKey: "content-encoding")?.lowercased() == "gzip" {
            body = try inflateGzip(body)
        }
        headers.removeValue(forKey: "transfer-encoding")
        headers.removeValue(forKey: "content-length")
        return Self(status: status, headers: headers, body: body)
    }

    private static func decodeChunks(_ bytes: Data) throws -> Data {
        var offset = 0
        var output = Data()
        while let line = bytes.range(of: newLine, in: offset..<bytes.count),
              let length = String(data: bytes[offset..<line.lowerBound], encoding: .ascii)?
                .split(separator: ";").first.flatMap({ Int($0, radix: 16) }), length >= 0 {
            if length == 0 {
                guard bytes.count >= line.upperBound + 2 else { break }
                return output
            }
            let start = line.upperBound
            guard length <= bytes.count - start - 2, output.count + length <= maximumBytes,
                  bytes[start + length] == 13, bytes[start + length + 1] == 10 else {
                throw USBEditorError.invalidResponse
            }
            output.append(bytes[start..<(start + length)])
            offset = start + length + 2
        }
        throw USBEditorError.invalidResponse
    }

    private static func inflateGzip(_ bytes: Data) throws -> Data {
        var stream = z_stream()
        guard inflateInit2_(&stream, 31, ZLIB_VERSION, Int32(MemoryLayout<z_stream>.size)) == Z_OK else {
            throw USBEditorError.invalidResponse
        }
        defer { inflateEnd(&stream) }
        return try bytes.withUnsafeBytes { raw in
            stream.next_in = UnsafeMutablePointer(mutating: raw.bindMemory(to: UInt8.self).baseAddress)
            stream.avail_in = UInt32(raw.count)
            var output = Data()
            var chunk = [UInt8](repeating: 0, count: 32_768)
            while true {
                let size = chunk.count
                let result = chunk.withUnsafeMutableBufferPointer { buffer in
                    stream.next_out = buffer.baseAddress
                    stream.avail_out = UInt32(buffer.count)
                    return inflate(&stream, Z_NO_FLUSH)
                }
                guard result == Z_OK || result == Z_STREAM_END else { throw USBEditorError.invalidResponse }
                let produced = size - Int(stream.avail_out)
                guard output.count + produced <= maximumBytes else { throw USBEditorError.tooLarge }
                output.append(contentsOf: chunk.prefix(produced))
                if result == Z_STREAM_END { return output }
            }
        }
    }
}
