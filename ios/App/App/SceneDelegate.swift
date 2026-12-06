import UIKit
import Capacitor

// UIScene lifecycle (Capacitor 8.5+). Apps built with the iOS 27 SDK that don't
// adopt scenes are stopped at launch by iOS 27 — that was the TestFlight build 3
// crash. Matches the Capacitor 8.6 SPM template; the window + bridge view
// controller are created here in code (no UISceneStoryboardFile in Info.plist,
// or iOS would build a second, unused CAPBridgeViewController from Main.storyboard).
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = CAPBridgeViewController()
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
