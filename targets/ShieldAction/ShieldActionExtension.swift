//
//  ShieldActionExtension.swift
//  ShieldAction
//
//  Created by Robert Herber on 2024-10-25.
//

import CryptoKit
import FamilyControls
import Foundation
import ManagedSettings
import UIKit

func handleShieldAction(
  configForSelectedAction: [String: Any],
  placeholders: [String: String?],
  applicationToken: ApplicationToken?,
  webdomainToken: WebDomainToken?,
  categoryToken: ActivityCategoryToken?
) -> ShieldActionResponse {
  logger.log("handleAction")
  if let actions = configForSelectedAction["actions"] as? [[String: Any]] {
    for action in actions {
      executeGenericAction(
        action: action,
        placeholders: placeholders,
        triggeredBy: "shieldAction",
        applicationToken: applicationToken,
        webdomainToken: webdomainToken,
        categoryToken: categoryToken
      )
    }
  }

  if let type = configForSelectedAction["type"] as? String {
    logger.log("type: \(type, privacy: .public)")
    if type == "disableBlockAllMode" {
      disableBlockAllMode(triggeredBy: "shieldAction")
    }

    let onlyFamilySelectionIdsContainingMonitoredActivityNames =
      configForSelectedAction["onlyFamilySelectionIdsContainingMonitoredActivityNames"] as? Bool
      ?? true

    let sortByGranularity = true

    if type == "unblockPossibleFamilyActivitySelection" {
      if let possibleFamilyActivitySelectionId = getPossibleFamilyActivitySelectionIds(
        applicationToken: applicationToken,
        webDomainToken: webdomainToken,
        categoryToken: categoryToken,
        onlyFamilySelectionIdsContainingMonitoredActivityNames:
          onlyFamilySelectionIdsContainingMonitoredActivityNames,
        sortByGranularity: sortByGranularity
      ).first?.id {
        if let selection = getFamilyActivitySelectionById(id: possibleFamilyActivitySelectionId) {
          unblockSelection(removeSelection: selection, triggeredBy: "shieldAction")
        }
      }
    }

    if type == "unblockAllPossibleFamilyActivitySelections" {
      let possibleFamilyActivitySelections = getPossibleFamilyActivitySelectionIds(
        applicationToken: applicationToken,
        webDomainToken: webdomainToken,
        categoryToken: categoryToken,
        onlyFamilySelectionIdsContainingMonitoredActivityNames:
          onlyFamilySelectionIdsContainingMonitoredActivityNames,
        sortByGranularity: sortByGranularity
      )

      for selection in possibleFamilyActivitySelections {
        unblockSelection(
          removeSelection: selection.selection,
          triggeredBy: "shieldAction"
        )
      }
    }

    if type == "whitelistPossibleFamilyActivitySelection" {
      if let possibleFamilyActivitySelectionId = getPossibleFamilyActivitySelectionIds(
        applicationToken: applicationToken,
        webDomainToken: webdomainToken,
        categoryToken: categoryToken,
        onlyFamilySelectionIdsContainingMonitoredActivityNames:
          onlyFamilySelectionIdsContainingMonitoredActivityNames,
        sortByGranularity: sortByGranularity
      ).first?.id {
        if let selection = getFamilyActivitySelectionById(id: possibleFamilyActivitySelectionId) {
          addSelectionToWhitelistAndUpdateBlock(
            whitelistSelection: selection,
            triggeredBy: "shieldAction"
          )
        }
      }
    }

    if type == "whitelistAllPossibleFamilyActivitySelections" {
      let possibleFamilyActivitySelections = getPossibleFamilyActivitySelectionIds(
        applicationToken: applicationToken,
        webDomainToken: webdomainToken,
        categoryToken: categoryToken,
        onlyFamilySelectionIdsContainingMonitoredActivityNames:
          onlyFamilySelectionIdsContainingMonitoredActivityNames,
        sortByGranularity: sortByGranularity
      )

      for selection in possibleFamilyActivitySelections {
        addSelectionToWhitelistAndUpdateBlock(
          whitelistSelection: selection.selection,
          triggeredBy: "shieldAction"
        )
      }
    }

    if type == "resetBlocks" {
      resetBlocks(triggeredBy: "shieldAction")
    }

    let url = configForSelectedAction["url"] as? String

    if type == "openUrl" {
      openUrl(urlString: url ?? "device-activity://")
    }

    if type == "openUrlWithDispatch" {
      DispatchQueue.main.async(execute: {
        openUrl(urlString: url ?? "device-activity://")
      })
    }

    if type == "sendNotification" {
      if let payload = configForSelectedAction["payload"] as? [String: Any] {
        sendNotification(contents: payload, placeholders: [:])
      }
    }

    if type == "addCurrentToWhitelist" {
      var selection = getCurrentWhitelist()

      if let applicationToken = applicationToken {
        selection.applicationTokens.insert(applicationToken)
      }

      if let webdomainToken = webdomainToken {
        selection.webDomainTokens.insert(webdomainToken)
      }

      if let categoryToken = categoryToken {
        selection.categoryTokens.insert(categoryToken)
      }

      saveCurrentWhitelist(whitelist: selection)
      updateBlock(triggeredBy: "shieldAction")
    }
  }

  CFPreferencesAppSynchronize(kCFPreferencesCurrentApplication)

  if let behavior = configForSelectedAction["behavior"] as? String {
    if behavior == "defer" {
      return .defer
    }
  }

  return .close
}

// Only a deliberate tap on the supported Open Curfy action writes this
// single-use handoff. Apple provides the opaque ApplicationToken HERE;
// the app reads only an index in its already-committed private selection.
// No app token, bundle ID, title, or website identity crosses into JS.
private let curfyShieldHandoffKey = "curfy-shield-handoff-v1"

private func prepareCurfyShieldHandoff(_ token: ApplicationToken?) -> Bool {
  guard let token = token,
        let defaults = userDefaults,
        let committedId = defaults.string(forKey: "curfy-scheduled-selection-id"),
        ["curfy-block-custom", "curfy-block-social", "curfy-block-most"].contains(committedId),
        let saved = defaults.dictionary(forKey: FAMILY_ACTIVITY_SELECTION_ID_KEY)?[committedId] as? String,
        let selection = getFamilyActivitySelectionById(id: committedId),
        selection.applicationTokens.contains(token),
        selection.categoryTokens.isEmpty, selection.webDomainTokens.isEmpty
  else {
    userDefaults?.removeObject(forKey: curfyShieldHandoffKey)
    return false
  }
  do {
    // MUST match CurfyProtectedAppsModule's canonical sort and revision.
    // Set iteration order is non-deterministic; a different order can
    // accidentally put a Premium user into another app's hold.
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys]
    let sorted = try selection.applicationTokens.map { app in
      (try encoder.encode(app).base64EncodedString(), app)
    }.sorted { $0.0 < $1.0 }
    guard let index = sorted.firstIndex(where: { $0.1 == token }) else {
      defaults.removeObject(forKey: curfyShieldHandoffKey)
      return false
    }
    let revision = SHA256.hash(data: Data(saved.utf8))
      .map { String(format: "%02x", $0) }.joined()
    let nonce = UUID().uuidString
    let payload: [String: Any] = [
      "version": 1,
      "selectionId": committedId,
      "revision": revision,
      "index": index,
      "createdAtMs": Int64(Date().timeIntervalSince1970 * 1000),
      "nonce": nonce
    ]
    defaults.set(payload, forKey: curfyShieldHandoffKey)
    // Explicit cross-process flush before iOS launches the controlling app.
    _ = defaults.synchronize()
    guard let stored = defaults.dictionary(forKey: curfyShieldHandoffKey),
          stored["nonce"] as? String == nonce else {
      defaults.removeObject(forKey: curfyShieldHandoffKey)
      return false
    }
    return true
  } catch {
    defaults.removeObject(forKey: curfyShieldHandoffKey)
    logger.error("Unable to prepare a private Curfy shield handoff")
    return false
  }
}

func handleAction(
  action: ShieldAction,
  completionHandler: @escaping (ShieldActionResponse) -> Void,
  applicationToken: ApplicationToken?,
  webdomainToken: WebDomainToken?,
  categoryToken: ActivityCategoryToken?
) {
  CFPreferencesAppSynchronize(kCFPreferencesCurrentApplication)

  // Apple's supported response opens Curfy, not the shielded app. Hand its
  // precise protected-app row to our native app module first, so Curfy can
  // open the matching hold directly rather than making the user choose again.
  if action == .secondaryButtonPressed {
    if #available(iOS 26.5, *) {
      if !prepareCurfyShieldHandoff(applicationToken) {
        // The app can still open its Home picker if App Group data is stale.
        logger.error("Curfy handoff unavailable; keeping the regular app picker")
      }
      completionHandler(.openParentalControlsApp)
    } else {
      completionHandler(.none)
    }
    return
  }
  if action == .primaryButtonPressed {
    if #available(iOS 26.5, *) {
      // "Not now" must never navigate a future manual Curfy open.
      userDefaults?.removeObject(forKey: curfyShieldHandoffKey)
    } else {
      // iOS before 26.5 cannot launch a parental-controls app from a
      // shield. Its visible button says Go to Home Screen. When the user
      // subsequently opens Curfy manually, take them straight to the
      // correct hold rather than asking them to pick the app again.
      _ = prepareCurfyShieldHandoff(applicationToken)
    }
  }

  if let shieldActionConfig = getActivitySelectionPrefixedConfigFromUserDefaults(
    keyPrefix: SHIELD_ACTIONS_FOR_SELECTION_PREFIX,
    fallbackKey: SHIELD_ACTIONS_KEY,
    applicationToken: applicationToken,
    webDomainToken: webdomainToken,
    categoryToken: categoryToken
  ) {
    let actionButton = action == .primaryButtonPressed ? "primary" : "secondary"
    let familyActivitySelectionId = getPossibleFamilyActivitySelectionIds(
      applicationToken: applicationToken,
      webDomainToken: webdomainToken,
      categoryToken: categoryToken,
      onlyFamilySelectionIdsContainingMonitoredActivityNames: true,
      sortByGranularity: true
    ).first
    if let configForSelectedAction = shieldActionConfig[actionButton] as? [String: Any] {
      let placeholders: [String: String?] = [
        "action": actionButton,
        "applicationName": applicationToken != nil
          ? Application(token: applicationToken!).localizedDisplayName : nil,
        "webDomain": webdomainToken != nil
          ? WebDomain(
            token: webdomainToken!
          ).domain : nil,
        "familyActivitySelectionId": familyActivitySelectionId?.id
      ]

      let response = handleShieldAction(
        configForSelectedAction: configForSelectedAction,
        placeholders: placeholders,
        applicationToken: applicationToken,
        webdomainToken: webdomainToken,
        categoryToken: categoryToken
      )
      if let delay = configForSelectedAction["delay"] as? Double {
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
          completionHandler(response)
        }
      } else {
        completionHandler(response)
      }
    } else {
      completionHandler(.close)
    }
  } else {
    completionHandler(.close)
  }
}

// Override the functions below to customize the shield actions used in various situations.
// The system provides a default response for any functions that your subclass doesn't override.
// Make sure that your class name matches the NSExtensionPrincipalClass in your Info.plist.
class ShieldActionExtension: ShieldActionDelegate {
  override func handle(
    action: ShieldAction, for application: ApplicationToken,
    completionHandler: @escaping (ShieldActionResponse) -> Void
  ) {
    logger.log("handle application")

    handleAction(
      action: action,
      completionHandler: completionHandler,
      applicationToken: application,
      webdomainToken: nil,
      categoryToken: nil
    )
  }

  override func handle(
    action: ShieldAction, for webDomain: WebDomainToken,
    completionHandler: @escaping (ShieldActionResponse) -> Void
  ) {
    logger.log("handle domain")

    handleAction(
      action: action,
      completionHandler: completionHandler,
      applicationToken: nil,
      webdomainToken: webDomain,
      categoryToken: nil
    )
  }

  override func handle(
    action: ShieldAction, for category: ActivityCategoryToken,
    completionHandler: @escaping (ShieldActionResponse) -> Void
  ) {
    logger.log("handle category")

    handleAction(
      action: action,
      completionHandler: completionHandler,
      applicationToken: nil,
      webdomainToken: nil,
      categoryToken: category
    )
  }
}
