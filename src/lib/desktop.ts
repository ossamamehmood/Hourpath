/** Where the Windows app is published. Releases are built by .github/workflows/desktop.yml. */
export const DESKTOP_VERSION = "1.4.0";
export const DESKTOP_RELEASES_URL = "https://github.com/ossamamehmood/Hourpath/releases";
export const DESKTOP_DOWNLOAD_URL = `${DESKTOP_RELEASES_URL}/latest/download/HourPath-Setup-x64.exe`;
export const DESKTOP_MAC_URL = `${DESKTOP_RELEASES_URL}/latest/download/HourPath-macOS.dmg`;
/** Same-site links the download buttons use: they redirect to the newest build. */
export const DESKTOP_DIRECT_PATH = "/download/windows";
export const DESKTOP_MAC_PATH = "/download/mac";
export const DESKTOP_CHECKSUMS_URL = `${DESKTOP_RELEASES_URL}/latest/download/SHA256SUMS.txt`;
