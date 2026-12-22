import CoreSpotlight
import ExpoModulesCore
import UniformTypeIdentifiers

// The home-screen name is "MCR Gents" (longer names truncate), and iOS only
// matches an app's own name in Spotlight, so "Manchester Gents" found nothing.
// This indexes one Core Spotlight item for the app itself on every launch.
// Re-indexing the same uniqueIdentifier replaces the item, so it's idempotent,
// and it puts the item back if the system ever drops the index.
public class SpotlightAppDelegate: ExpoAppDelegateSubscriber {
  static let itemId = "manchester-gents-app"
  static let domain = "app"

  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    guard CSSearchableIndex.isIndexingAvailable() else {
      return false
    }
    DispatchQueue.global(qos: .utility).async {
      Self.indexApp()
    }
    return false
  }

  // Tapping the result opens the app. The app's current screen (or Home on a
  // cold start) is the right place, so there's nothing to route: claim the
  // activity so nothing else tries to treat it as a link.
  public func application(
    _ application: UIApplication,
    continue userActivity: NSUserActivity,
    restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
  ) -> Bool {
    guard userActivity.activityType == CSSearchableItemActionType,
      userActivity.userInfo?[CSSearchableItemActivityIdentifier] as? String == Self.itemId else {
      return false
    }
    return true
  }

  static func indexApp() {
    let attributes = CSSearchableItemAttributeSet(contentType: UTType.application)
    attributes.title = "Manchester Gents"
    attributes.displayName = "Manchester Gents"
    attributes.alternateNames = ["MCR Gents", "Manchester Gents"]
    attributes.contentDescription = "The club's app: nights, chats and photos from the quarterly suited social."
    attributes.keywords = ["Manchester Gents", "MCR Gents", "Manchester", "Gents", "gentlemen", "social", "club", "nights"]
    if let icon = appIcon(), let data = icon.pngData() {
      attributes.thumbnailData = data
    }

    let item = CSSearchableItem(uniqueIdentifier: itemId, domainIdentifier: domain, attributeSet: attributes)
    // Never expires (the default is 30 days).
    item.expirationDate = Date.distantFuture
    CSSearchableIndex.default().indexSearchableItems([item]) { error in
      if let error {
        NSLog("Spotlight: couldn't index the app: %@", error.localizedDescription)
      }
    }
  }

  static func appIcon() -> UIImage? {
    guard let icons = Bundle.main.infoDictionary?["CFBundleIcons"] as? [String: Any],
      let primary = icons["CFBundlePrimaryIcon"] as? [String: Any],
      let files = primary["CFBundleIconFiles"] as? [String],
      let name = files.last else {
      return UIImage(named: "AppIcon")
    }
    return UIImage(named: name)
  }
}
