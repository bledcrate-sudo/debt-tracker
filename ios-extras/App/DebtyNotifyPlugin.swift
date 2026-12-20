// Gives the web app the phone's notification key (BackgroundRefresh.swift),
// so the signed-in app can register this phone for new-transaction alerts.
// Scheduled reminders go through @capacitor/local-notifications instead.

import Capacitor
import Foundation

@objc(DebtyNotifyPlugin)
public class DebtyNotifyPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "DebtyNotifyPlugin"
    public let jsName = "DebtyNotify"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "deviceKey", returnType: CAPPluginReturnPromise)
    ]

    @objc public func deviceKey(_ call: CAPPluginCall) {
        BackgroundRefresh.schedule()
        call.resolve(["key": BackgroundRefresh.deviceKey])
    }
}
