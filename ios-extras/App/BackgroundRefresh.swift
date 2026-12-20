// Background refresh for notifications. A sideloaded app can't receive push
// (that needs Apple's push entitlement, which a free Apple ID can't sign),
// but it can ask iOS to wake it now and then. When woken, it asks the Debty
// server for bank transactions synced since the last check and shows them
// as local notifications. iOS decides when that happens: usually a few
// times a day, more often the more the app is used; never after the app is
// force-quit or in Low Power Mode.
//
// Server: POST /api/notify/poll (app/api/notify/poll/route.ts), with the
// phone's own random key, which the signed-in app registers.

import BackgroundTasks
import Foundation
import Security
import UserNotifications

enum BackgroundRefresh {
    /// Also listed in Info.plist (BGTaskSchedulerPermittedIdentifiers).
    static let taskId = "com.debttracker.app.refresh"

    static var serverURL: URL? {
        (Bundle.main.object(forInfoDictionaryKey: "DebtyServerURL") as? String).flatMap(URL.init(string:))
    }

    /// The phone's own random key for notification checks, made once.
    static var deviceKey: String {
        let store = UserDefaults.standard
        if let key = store.string(forKey: "debtyNotifyKey"), key.count == 64 { return key }
        var bytes = [UInt8](repeating: 0, count: 32)
        if SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) != errSecSuccess {
            bytes = (0..<32).map { _ in UInt8.random(in: 0...255) }
        }
        let key = bytes.map { String(format: "%02x", $0) }.joined()
        store.set(key, forKey: "debtyNotifyKey")
        return key
    }

    /// Must run before the app finishes launching (AppDelegate).
    static func register() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: taskId, using: nil) { task in
            guard let refresh = task as? BGAppRefreshTask else {
                task.setTaskCompleted(success: false)
                return
            }
            handle(refresh)
        }
    }

    /// Asks iOS for the next wake-up (no sooner than 30 minutes from now).
    static func schedule() {
        let request = BGAppRefreshTaskRequest(identifier: taskId)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 30 * 60)
        try? BGTaskScheduler.shared.submit(request)
    }

    private static func handle(_ task: BGAppRefreshTask) {
        schedule() // keep the chain going
        let request = check { ok in task.setTaskCompleted(success: ok) }
        task.expirationHandler = { request?.cancel() }
    }

    private struct Poll: Decodable {
        struct Item: Decodable {
            let title: String
            let body: String
        }
        let notifications: [Item]
    }

    /// Fetches new notifications from the server and posts them.
    @discardableResult
    static func check(completion: @escaping (Bool) -> Void) -> URLSessionDataTask? {
        guard let base = serverURL else {
            completion(false)
            return nil
        }
        var req = URLRequest(url: base.appendingPathComponent("api/notify/poll"))
        req.httpMethod = "POST"
        req.timeoutInterval = 20
        req.setValue("Bearer \(deviceKey)", forHTTPHeaderField: "Authorization")
        let task = URLSession.shared.dataTask(with: req) { data, response, _ in
            guard let data = data,
                  (response as? HTTPURLResponse)?.statusCode == 200,
                  let poll = try? JSONDecoder().decode(Poll.self, from: data)
            else {
                completion(false)
                return
            }
            let center = UNUserNotificationCenter.current()
            let group = DispatchGroup()
            for item in poll.notifications {
                let content = UNMutableNotificationContent()
                content.title = item.title
                content.body = item.body
                content.sound = .default
                group.enter()
                center.add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)) { _ in
                    group.leave()
                }
            }
            group.notify(queue: .main) { completion(true) }
        }
        task.resume()
        return task
    }
}
