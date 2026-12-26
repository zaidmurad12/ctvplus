package com.cinemanatvrn

import android.graphics.ImageFormat
import android.graphics.Rect
import android.graphics.YuvImage
import android.media.Image
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaCodecList
import android.media.MediaFormat
import android.os.Build
import android.os.SystemClock
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.util.concurrent.Executors

/**
 * Pictures of the film while seeking. The sources send none, but every title has a light 240p file:
 * the part of its index that lists the keyframes is read once (about 1 MB), then each picture is one keyframe (about 10 KB), decoded alone.
 *
 * Only ever a *software* decoder: the TV has few hardware ones and the film is using one. One thread,
 * one picture at a time (JS asks for the next only once it has this one). Any failure is just "no picture".
 */
class SeekPreviewModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  override fun getName() = "SeekPreview"

  private val executor = Executors.newSingleThreadExecutor { task ->
    Thread(task, "seek-preview").apply { priority = Thread.MIN_PRIORITY }
  }
  private val dir by lazy { File(context.cacheDir, "seek-preview") }

  // Bumped by every open/close: work started for an earlier film stops at its next step.
  @Volatile private var session = 0
  private var url: String? = null
  private var index: Mp4KeyframeIndex? = null

  @ReactMethod
  fun open(fileUrl: String, promise: Promise) {
    val mine = ++session
    executor.execute {
      url = null
      index = null
      dir.deleteRecursively()
      val ready = try {
        if (softwareDecoder == null) false
        else {
          index = readIndex(fileUrl, mine)
          url = fileUrl
          index != null
        }
      } catch (e: Throwable) {
        false
      }
      promise.resolve(ready && mine == session)
    }
  }

  /** The picture at (just before) this time, as a file:// address - or null. */
  @ReactMethod
  fun frame(seconds: Double, promise: Promise) {
    val mine = session
    executor.execute {
      val result = try {
        if (mine != session) null else makeFrame((seconds * 1000).toLong())
      } catch (e: Throwable) {
        null
      }
      promise.resolve(result)
    }
  }

  @ReactMethod
  fun close() {
    session++
    executor.execute {
      url = null
      index = null
      dir.deleteRecursively()
    }
  }

  override fun invalidate() {
    session++
    executor.shutdown()
    super.invalidate()
  }

  private fun makeFrame(timeMs: Long): String? {
    val idx = index ?: return null
    val from = url ?: return null
    val key = idx.indexAt(timeMs)
    val file = File(dir, "${session}-$key.jpg")
    if (!file.exists()) {
      val size = idx.sizes[key]
      if (size <= 0 || size > MAX_FRAME) return null
      val sample = idx.toAnnexB(download(from, idx.offsets[key], size, -1)) ?: return null
      val nv21 = decode(idx, sample) ?: return null
      dir.mkdirs()
      val temp = File(dir, "part")
      FileOutputStream(temp).use {
        YuvImage(nv21.bytes, ImageFormat.NV21, nv21.width, nv21.height, null)
            .compressToJpeg(Rect(0, 0, nv21.width, nv21.height), 80, it)
      }
      if (!temp.renameTo(file)) return null
    }
    return "file://${file.absolutePath}"
  }

  /** Walks the file's top-level boxes (their 16-byte headers only) to the index, and reads that. */
  private fun readIndex(from: String, mine: Int): Mp4KeyframeIndex? {
    var at = 0L
    repeat(12) {
      if (mine != session) return null
      val head = ByteBuffer.wrap(download(from, at, 16, mine))
      var size = head.getInt(0).toLong() and 0xffffffffL
      var headerSize = 8
      if (size == 1L) {
        size = head.getLong(8)
        headerSize = 16
      }
      val type = String(head.array(), 4, 4, Charsets.ISO_8859_1)
      if (type == "moov") {
        if (size <= headerSize) return null
        return Mp4KeyframeIndex.load(at + headerSize, size - headerSize) { offset, length -> download(from, offset, length, mine) }
      }
      if (size < headerSize) return null
      at += size
    }
    return null
  }

  /** Exactly these bytes. A server that ignores the range is refused, never read whole. */
  private fun download(from: String, offset: Long, length: Int, mine: Int): ByteArray {
    val connection = URL(from).openConnection() as HttpURLConnection
    var complete = false
    try {
      connection.connectTimeout = 8000
      connection.readTimeout = 10000
      connection.setRequestProperty("Range", "bytes=$offset-${offset + length - 1}")
      connection.setRequestProperty("Accept-Encoding", "identity")
      if (connection.responseCode != 206) throw IllegalStateException("no ranges")
      val out = ByteArray(length)
      connection.inputStream.use { input ->
        var got = 0
        while (got < length) {
          if (mine >= 0 && mine != session) throw IllegalStateException("closed")
          val n = input.read(out, got, minOf(length - got, 65536))
          if (n < 0) throw IllegalStateException("short")
          got += n
        }
      }
      complete = true
      return out
    } finally {
      // A finished answer leaves the connection open for the next request (reading the index takes several).
      if (!complete) connection.disconnect()
    }
  }

  private class Picture(val bytes: ByteArray, val width: Int, val height: Int)

  private fun decode(idx: Mp4KeyframeIndex, sample: ByteArray): Picture? {
    val name = softwareDecoder ?: return null
    val codec = MediaCodec.createByCodecName(name)
    try {
      val format = MediaFormat.createVideoFormat("video/avc", idx.width, idx.height)
      format.setByteBuffer("csd-0", ByteBuffer.wrap(idx.csd0))
      format.setByteBuffer("csd-1", ByteBuffer.wrap(idx.csd1))
      format.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
      format.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, maxOf(sample.size, 65536))
      codec.configure(format, null, null, 0)
      codec.start()
      val info = MediaCodec.BufferInfo()
      val deadline = SystemClock.elapsedRealtime() + 1500
      var sent = 0
      while (SystemClock.elapsedRealtime() < deadline) {
        // The one frame, then "that was the last": the decoder hands its picture over at once.
        if (sent < 2) {
          val input = codec.dequeueInputBuffer(10000)
          if (input >= 0) {
            if (sent == 0) {
              val buffer = codec.getInputBuffer(input) ?: return null
              buffer.clear()
              buffer.put(sample)
              codec.queueInputBuffer(input, 0, sample.size, 0, 0)
            } else {
              codec.queueInputBuffer(input, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            }
            sent++
          }
        }
        val output = codec.dequeueOutputBuffer(info, 10000)
        if (output >= 0) {
          if (info.size > 0) {
            return codec.getOutputImage(output)?.let { image -> image.use { toNv21(it) } }
          }
          codec.releaseOutputBuffer(output, false)
          if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return null
        }
      }
      return null
    } finally {
      runCatching { codec.stop() }
      codec.release()
    }
  }

  private fun toNv21(image: Image): Picture {
    val crop = image.cropRect
    val width = crop.width() and 1.inv()
    val height = crop.height() and 1.inv()
    val out = ByteArray(width * height * 3 / 2)
    val y = image.planes[0]
    for (row in 0 until height) {
      val start = (crop.top + row) * y.rowStride + crop.left * y.pixelStride
      for (col in 0 until width) out[row * width + col] = y.buffer.get(start + col * y.pixelStride)
    }
    val u = image.planes[1]
    val v = image.planes[2]
    var at = width * height
    for (row in 0 until height / 2) {
      val uStart = (crop.top / 2 + row) * u.rowStride + crop.left / 2 * u.pixelStride
      val vStart = (crop.top / 2 + row) * v.rowStride + crop.left / 2 * v.pixelStride
      for (col in 0 until width / 2) {
        out[at++] = v.buffer.get(vStart + col * v.pixelStride)
        out[at++] = u.buffer.get(uStart + col * u.pixelStride)
      }
    }
    return Picture(out, width, height)
  }

  private val softwareDecoder: String? by lazy {
    runCatching {
      MediaCodecList(MediaCodecList.REGULAR_CODECS)
          .codecInfos
          .firstOrNull { !it.isEncoder && isSoftware(it) && it.supportedTypes.any { type -> type.equals("video/avc", true) } }
          ?.name
    }.getOrNull()
  }

  private fun isSoftware(info: MediaCodecInfo): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) return info.isSoftwareOnly
    val name = info.name.lowercase()
    return name.startsWith("omx.google.") || name.startsWith("c2.android.")
  }

  companion object {
    private const val MAX_FRAME = 512 * 1024
  }
}
