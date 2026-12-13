// Bounded lock-free single-producer/single-consumer ring. Storage allocated at
// construction (off the audio thread); push/pop never allocate or block.
#pragma once
#include <atomic>
#include <cstddef>
#include <memory>
#include <type_traits>

namespace sm {

template <typename T>
class SpscRing {
  static_assert(std::is_trivially_copyable_v<T>, "ring items must be trivially copyable");

 public:
  explicit SpscRing(size_t capacityPow2) {
    size_t cap = 1;
    while (cap < capacityPow2) cap <<= 1;
    mask_ = cap - 1;
    data_ = std::make_unique<T[]>(cap);
  }
  size_t capacity() const { return mask_ + 1; }

  bool push(const T& v) {
    const size_t w = write_.load(std::memory_order_relaxed);
    const size_t r = read_.load(std::memory_order_acquire);
    if (w - r > mask_) return false;
    data_[w & mask_] = v;
    write_.store(w + 1, std::memory_order_release);
    return true;
  }
  bool pop(T& out) {
    const size_t r = read_.load(std::memory_order_relaxed);
    const size_t w = write_.load(std::memory_order_acquire);
    if (r == w) return false;
    out = data_[r & mask_];
    read_.store(r + 1, std::memory_order_release);
    return true;
  }
  size_t sizeApprox() const {
    return write_.load(std::memory_order_acquire) - read_.load(std::memory_order_acquire);
  }

 private:
  std::unique_ptr<T[]> data_;
  size_t mask_ = 0;
  alignas(64) std::atomic<size_t> write_{0};
  alignas(64) std::atomic<size_t> read_{0};
};

static_assert(std::atomic<size_t>::is_always_lock_free, "size_t atomics must be lock-free");
static_assert(std::atomic<uint64_t>::is_always_lock_free, "uint64 atomics must be lock-free");

}  // namespace sm
