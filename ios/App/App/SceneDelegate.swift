import UIKit
import AVFoundation
import Capacitor

/// The speech plugin leaves the audio session in record mode; this puts playback back.
@objc(AudioModePlugin)
class AudioModePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "AudioModePlugin"
    let jsName = "AudioMode"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "playback", returnType: CAPPluginReturnPromise)
    ]

    @objc func playback(_ call: CAPPluginCall) {
        let session = AVAudioSession.sharedInstance()
        do {
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            try session.setCategory(.playback, mode: .default)
            call.resolve()
        } catch {
            call.reject(error.localizedDescription)
        }
    }
}

class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(AudioModePlugin())
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = MainViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
