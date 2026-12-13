// Portable file helpers for UTF-8 paths (off the audio thread only).
// Windows: the C runtime reads narrow paths in the ANSI code page and std::rename refuses to replace an
// existing file, so both go through the wide-character Win32 APIs there.
#pragma once
#include <cstdio>
#include <string>
#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#endif

namespace sm {

#ifdef _WIN32
inline std::wstring widen(const std::string& s) {
  if (s.empty()) return std::wstring();
  const int n = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, s.data(), int(s.size()), nullptr, 0);
  if (n <= 0) return std::wstring();
  std::wstring w(size_t(n), L'\0');
  MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, s.data(), int(s.size()), &w[0], n);
  return w;
}
#endif

inline FILE* openUtf8(const std::string& path, const char* mode) {
#ifdef _WIN32
  const std::wstring p = widen(path), m = widen(mode);
  if (p.empty()) return nullptr;
  return _wfopen(p.c_str(), m.c_str());
#else
  return std::fopen(path.c_str(), mode);
#endif
}

/// Atomically replaces `to` with `from` (same directory); true on success.
inline bool replaceFile(const std::string& from, const std::string& to) {
#ifdef _WIN32
  const std::wstring f = widen(from), t = widen(to);
  return !f.empty() && !t.empty() && MoveFileExW(f.c_str(), t.c_str(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH) != 0;
#else
  return std::rename(from.c_str(), to.c_str()) == 0;
#endif
}

inline void removeFile(const std::string& path) {
#ifdef _WIN32
  const std::wstring p = widen(path);
  if (!p.empty()) DeleteFileW(p.c_str());
#else
  std::remove(path.c_str());
#endif
}

}  // namespace sm
