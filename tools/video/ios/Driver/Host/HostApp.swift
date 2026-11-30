import SwiftUI

// An empty stand-in: Xcode needs a host app for a UI-test bundle. The tests drive Retro Dev by bundle id.
@main
struct HostApp: App {
    var body: some Scene { WindowGroup { Text("video driver") } }
}
