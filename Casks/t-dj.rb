# Written by scripts/release/cask.mjs after a release is published (docs/RELEASING.md): do not edit by hand.
cask "t-dj" do
  version "1.1.0"
  sha256 "732530433833901d31ebd6f512da56ec94218beae8c9dc03e185d8ce121dffa5"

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
