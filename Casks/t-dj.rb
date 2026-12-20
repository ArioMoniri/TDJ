# Written by scripts/release/cask.mjs after a release is published (docs/RELEASING.md): do not edit by hand.
cask "t-dj" do
  version "1.1.4"
  sha256 "c432a2bd52a3c69d743b2ea44c3233df59fa98e95c36010fab3123f945e17847"

  url "https://github.com/ArioMoniri/TDJ/releases/download/v#{version}/T-DJ-#{version}-macOS.dmg"
  name "T-DJ"
  desc "Compose and play tango milongas: tandas, cortinas and the shape of the night"
  homepage "https://github.com/ArioMoniri/TDJ"

  livecheck do
    url :url
    strategy :github_latest
  end

  auto_updates true
  depends_on macos: :ventura

  app "T-DJ.app"

  zap trash: [
    "~/Library/Application Support/com.ariomoniri.tdj",
    "~/Library/Caches/com.ariomoniri.tdj",
    "~/Library/HTTPStorages/com.ariomoniri.tdj",
    "~/Library/Logs/com.ariomoniri.tdj",
    "~/Library/Preferences/com.ariomoniri.tdj.plist",
    "~/Library/Saved Application State/com.ariomoniri.tdj.savedState",
    "~/Library/WebKit/com.ariomoniri.tdj",
  ]
end
