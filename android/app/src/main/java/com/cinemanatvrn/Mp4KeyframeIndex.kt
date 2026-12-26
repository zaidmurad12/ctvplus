package com.cinemanatvrn

import java.nio.ByteBuffer

/**
 * Where every keyframe of an MP4's video track is (time, file offset, size), read from the file's
 * own index (its "moov" box). Plain JVM code - no Android classes - so it can be checked off-device.
 * Used by SeekPreviewModule: one keyframe of a 240p file is about 10 KB, so a picture of any moment
 * costs one tiny request.
 */
class Mp4KeyframeIndex private constructor(
    val timesMs: LongArray,
    val offsets: LongArray,
    val sizes: IntArray,
    val width: Int,
    val height: Int,
    /** SPS / PPS as MediaCodec wants them (each NAL behind a start code). */
    val csd0: ByteArray,
    val csd1: ByteArray,
    private val nalLengthSize: Int,
) {
  /** The last keyframe at or before the given time. */
  fun indexAt(timeMs: Long): Int {
    var lo = 0
    var hi = timesMs.size - 1
    while (lo < hi) {
      val mid = (lo + hi + 1) / 2
      if (timesMs[mid] <= timeMs) lo = mid else hi = mid - 1
    }
    return lo
  }

  /** MP4 stores each NAL behind its length; a decoder wants start codes instead. */
  fun toAnnexB(sample: ByteArray): ByteArray? {
    val out = java.io.ByteArrayOutputStream(sample.size + 64)
    var at = 0
    while (at + nalLengthSize <= sample.size) {
      var len = 0
      for (i in 0 until nalLengthSize) len = (len shl 8) or (sample[at + i].toInt() and 0xff)
      at += nalLengthSize
      if (len <= 0 || len > sample.size - at) return null
      out.write(START_CODE)
      out.write(sample, at, len)
      at += len
    }
    return out.toByteArray()
  }

  companion object {
    private val START_CODE = byteArrayOf(0, 0, 0, 1)

    private class Box(val start: Int, val end: Int)

    private fun children(buf: ByteBuffer, box: Box, visit: (String, Box) -> Unit) {
      var at = box.start
      while (at + 8 <= box.end) {
        val size = buf.getInt(at)
        if (size < 8 || size > box.end - at) return
        visit(typeAt(buf, at + 4), Box(at + 8, at + size))
        at += size
      }
    }

    private fun typeAt(buf: ByteBuffer, at: Int) = String(CharArray(4) { (buf.get(at + it).toInt() and 0xff).toChar() })

    private fun child(buf: ByteBuffer, box: Box?, name: String): Box? {
      if (box == null) return null
      var found: Box? = null
      children(buf, box) { type, b -> if (found == null && type == name) found = b }
      return found
    }

    // The boxes parseTrack reads. The rest - above all the sound track and `ctts` - is most of a film's
    // index (4-10 MB in all), and is never downloaded.
    private val WANTED = setOf("stsd", "stts", "stss", "stsc", "stsz", "stco", "co64")
    private const val STEP = 64 * 1024
    private const val MAX_TRACK = 24L * 1024 * 1024

    /**
     * The same index, reading only what it needs: `at` / `size` say where the `moov` box's content is in
     * the file, `read(offset, length)` returns exactly those bytes. The video track is laid out in memory
     * at its full size with the skipped boxes left empty, so parseTrack sees it as it is in the file.
     */
    fun load(at: Long, size: Long, read: (Long, Int) -> ByteArray): Mp4KeyframeIndex? {
      val end = at + size
      var pos = at
      while (pos + 8 <= end) {
        val head = ByteBuffer.wrap(read(pos, 8))
        val boxSize = head.getInt(0).toLong() and 0xffffffffL
        if (boxSize < 8 || boxSize > end - pos) return null
        if (typeAt(head, 4) == "trak" && boxSize <= MAX_TRACK) {
          loadTrack(pos + 8, (boxSize - 8).toInt(), read)?.let { return it }
        }
        pos += boxSize
      }
      return null
    }

    private fun loadTrack(at: Long, size: Int, read: (Long, Int) -> ByteArray): Mp4KeyframeIndex? {
      val bytes = ByteArray(size)
      val buf = ByteBuffer.wrap(bytes)
      var from = 0
      var to = 0
      // Makes these bytes present; what is read runs on to at least STEP, as the small boxes sit together.
      fun need(start: Int, length: Int) {
        val end = minOf(size, start + length)
        if (start >= from && end <= to) return
        if (start < from || start > to) {
          from = start
          to = start
        }
        val until = minOf(size, maxOf(end, to + STEP))
        read(at + to, until - to).copyInto(bytes, to)
        to = until
      }
      fun walk(box: Box, visit: (String, Box) -> Unit) {
        var p = box.start
        while (p + 8 <= box.end) {
          need(p, 8)
          val boxSize = buf.getInt(p)
          if (boxSize < 8 || boxSize > box.end - p) return
          visit(typeAt(buf, p + 4), Box(p + 8, p + boxSize))
          p += boxSize
        }
      }
      var video = false
      walk(Box(0, size)) { type, mdia ->
        if (type == "mdia") walk(mdia) { inner, box ->
          when (inner) {
            "mdhd" -> need(box.start, box.end - box.start)
            "hdlr" -> {
              need(box.start, 12)
              video = typeAt(buf, box.start + 8) == "vide"
            }
            "minf" -> if (video) walk(box) { name, stbl ->
              if (name == "stbl") walk(stbl) { table, content -> if (table in WANTED) need(content.start, content.end - content.start) }
            }
          }
        }
      }
      return if (video) parseTrack(buf, Box(0, size)) else null
    }

    /** `moov`: the box's content, without its own 8-byte header. Null for anything but H.264. */
    fun parse(moov: ByteArray): Mp4KeyframeIndex? {
      val buf = ByteBuffer.wrap(moov)
      var result: Mp4KeyframeIndex? = null
      children(buf, Box(0, moov.size)) { type, trak ->
        if (type == "trak" && result == null) result = parseTrack(buf, trak)
      }
      return result
    }

    private fun parseTrack(buf: ByteBuffer, trak: Box): Mp4KeyframeIndex? {
      val mdia = child(buf, trak, "mdia") ?: return null
      val hdlr = child(buf, mdia, "hdlr") ?: return null
      if (typeAt(buf, hdlr.start + 8) != "vide") return null
      val mdhd = child(buf, mdia, "mdhd") ?: return null
      val timescale = buf.getInt(mdhd.start + if (buf.get(mdhd.start).toInt() == 1) 20 else 12).toLong()
      if (timescale <= 0) return null
      val stbl = child(buf, child(buf, mdia, "minf"), "stbl") ?: return null

      // Codec setup: stsd > avc1 > avcC.
      val stsd = child(buf, stbl, "stsd") ?: return null
      val entry = stsd.start + 8
      if (typeAt(buf, entry + 4) != "avc1") return null
      val width = buf.getShort(entry + 32).toInt() and 0xffff
      val height = buf.getShort(entry + 34).toInt() and 0xffff
      val avcC = child(buf, Box(entry + 86, entry + buf.getInt(entry)), "avcC") ?: return null
      val nalLengthSize = (buf.get(avcC.start + 4).toInt() and 3) + 1
      var at = avcC.start + 5
      fun parameterSets(count: Int): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        repeat(count) {
          val len = buf.getShort(at).toInt() and 0xffff
          out.write(START_CODE)
          out.write(buf.array(), at + 2, len)
          at += 2 + len
        }
        return out.toByteArray()
      }
      val csd0 = parameterSets(buf.get(at++).toInt() and 31)
      val csd1 = parameterSets(buf.get(at++).toInt() and 0xff)

      val stsz = child(buf, stbl, "stsz") ?: return null
      val stts = child(buf, stbl, "stts") ?: return null
      val stsc = child(buf, stbl, "stsc") ?: return null
      val stss = child(buf, stbl, "stss") ?: return null
      val stco = child(buf, stbl, "stco")
      val chunks = stco ?: child(buf, stbl, "co64") ?: return null
      val fixedSize = buf.getInt(stsz.start + 4)
      val sampleCount = buf.getInt(stsz.start + 8)
      val chunkCount = buf.getInt(chunks.start + 4)
      val stscCount = buf.getInt(stsc.start + 4)
      val sttsCount = buf.getInt(stts.start + 4)
      val keyCount = buf.getInt(stss.start + 4)
      if (keyCount <= 0 || stscCount <= 0 || sttsCount <= 0) return null

      val times = LongArray(keyCount)
      val offsets = LongArray(keyCount)
      val sizes = IntArray(keyCount)
      var key = 0
      var sample = 0
      var stscAt = 0
      var sttsAt = 0
      var sttsLeft = buf.getInt(stts.start + 8)
      var time = 0L
      var chunk = 0
      while (chunk < chunkCount && sample < sampleCount && key < keyCount) {
        while (stscAt + 1 < stscCount && buf.getInt(stsc.start + 8 + (stscAt + 1) * 12) <= chunk + 1) stscAt++
        val perChunk = buf.getInt(stsc.start + 8 + stscAt * 12 + 4)
        var offset =
            if (stco != null) buf.getInt(chunks.start + 8 + chunk * 4).toLong() and 0xffffffffL
            else buf.getLong(chunks.start + 8 + chunk * 8)
        var i = 0
        while (i < perChunk && sample < sampleCount && key < keyCount) {
          val size = if (fixedSize != 0) fixedSize else buf.getInt(stsz.start + 12 + sample * 4)
          if (buf.getInt(stss.start + 8 + key * 4) == sample + 1) {
            times[key] = time * 1000 / timescale
            offsets[key] = offset
            sizes[key] = size
            key++
          }
          offset += size
          sample++
          while (sttsLeft == 0 && sttsAt + 1 < sttsCount) {
            sttsAt++
            sttsLeft = buf.getInt(stts.start + 8 + sttsAt * 8)
          }
          time += buf.getInt(stts.start + 12 + sttsAt * 8).toLong() and 0xffffffffL
          sttsLeft--
          i++
        }
        chunk++
      }
      if (key == 0) return null
      return Mp4KeyframeIndex(
          times.copyOf(key), offsets.copyOf(key), sizes.copyOf(key), width, height, csd0, csd1, nalLengthSize)
    }
  }
}
