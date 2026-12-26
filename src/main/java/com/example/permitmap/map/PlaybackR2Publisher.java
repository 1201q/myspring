package com.example.permitmap.map;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;
import java.util.zip.GZIPOutputStream;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Optional zero-dependency Cloudflare R2 (S3v4) publisher for immutable playback binaries.
 * Inactive when R2 credentials are not configured (local/CI tests and origin-only deployments).
 */
@Component
public class PlaybackR2Publisher {
  private static final DateTimeFormatter AMZ_DATE_FMT =
      DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC);
  private static final DateTimeFormatter DATE_STAMP_FMT =
      DateTimeFormatter.ofPattern("yyyyMMdd").withZone(ZoneOffset.UTC);
  private static final String IMMUTABLE_CC = "public, max-age=31536000, immutable";

  private final String endpoint;
  private final String bucket;
  private final String accessKeyId;
  private final String secretAccessKey;
  private final String publicBaseUrl;
  private final HttpClient http;

  public PlaybackR2Publisher(
      @Value("${permit.playback.r2.endpoint:${R2_ENDPOINT:}}") String endpoint,
      @Value("${permit.playback.r2.bucket:${R2_BUCKET:}}") String bucket,
      @Value("${permit.playback.r2.access-key-id:${R2_ACCESS_KEY_ID:}}") String accessKeyId,
      @Value("${permit.playback.r2.secret-access-key:${R2_SECRET_ACCESS_KEY:}}")
          String secretAccessKey,
      @Value("${permit.playback.public-base-url:${PERMIT_PLAYBACK_PUBLIC_BASE_URL:}}")
          String publicBaseUrl) {
    String cleanEndpoint = trimSlashes(endpoint);
    String cleanBucket = bucket == null ? "" : bucket.trim();
    if (!cleanBucket.isEmpty() && cleanEndpoint.endsWith("/" + cleanBucket)) {
      cleanEndpoint = cleanEndpoint.substring(0, cleanEndpoint.length() - cleanBucket.length() - 1);
    }
    this.endpoint = cleanEndpoint;
    this.bucket = cleanBucket;
    this.accessKeyId = accessKeyId == null ? "" : accessKeyId.trim();
    this.secretAccessKey = secretAccessKey == null ? "" : secretAccessKey.trim();
    this.publicBaseUrl = trimSlashes(publicBaseUrl);
    this.http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15)).build();
  }

  public static PlaybackR2Publisher disabled() {
    return new PlaybackR2Publisher("", "", "", "", "");
  }

  public boolean isUploadConfigured() {
    return !endpoint.isEmpty()
        && !bucket.isEmpty()
        && !accessKeyId.isEmpty()
        && !secretAccessKey.isEmpty();
  }

  public String publicBaseUrl() {
    return publicBaseUrl;
  }

  public boolean hasPublicBaseUrl() {
    return !publicBaseUrl.isEmpty();
  }

  /** Gzip-compresses a playback binary and uploads it to R2 with immutable cache metadata. */
  public void uploadGzippedBinary(String objectKey, Path rawFile) throws IOException {
    if (!isUploadConfigured()) return;
    byte[] compressed = gzipFile(rawFile);
    putObject(objectKey, compressed, "application/octet-stream", "gzip", IMMUTABLE_CC);
  }

  private static byte[] gzipFile(Path file) throws IOException {
    var out = new ByteArrayOutputStream();
    try (var gz = new GZIPOutputStream(out);
        var in = Files.newInputStream(file)) {
      in.transferTo(gz);
    }
    return out.toByteArray();
  }

  private void putObject(
      String key, byte[] body, String contentType, String contentEncoding, String cacheControl)
      throws IOException {
    URI base = URI.create(endpoint);
    String host = base.getAuthority();
    String canonicalUri = "/" + encodeS3Path(bucket + "/" + key);
    Instant now = Instant.now();
    String amzDate = AMZ_DATE_FMT.format(now);
    String dateStamp = DATE_STAMP_FMT.format(now);
    String payloadHash = "UNSIGNED-PAYLOAD";

    Map<String, String> headers = new TreeMap<>();
    headers.put("cache-control", cacheControl);
    headers.put("content-encoding", contentEncoding);
    headers.put("content-type", contentType);
    headers.put("host", host);
    headers.put("x-amz-content-sha256", payloadHash);
    headers.put("x-amz-date", amzDate);

    String canonicalHeaders =
        headers.entrySet().stream()
            .map(e -> e.getKey() + ":" + e.getValue().trim() + "\n")
            .collect(Collectors.joining());
    String signedHeaders = String.join(";", headers.keySet());
    String canonicalRequest =
        "PUT\n"
            + canonicalUri
            + "\n\n"
            + canonicalHeaders
            + "\n"
            + signedHeaders
            + "\n"
            + payloadHash;

    String credentialScope = dateStamp + "/auto/s3/aws4_request";
    String stringToSign =
        "AWS4-HMAC-SHA256\n"
            + amzDate
            + "\n"
            + credentialScope
            + "\n"
            + sha256Hex(canonicalRequest);

    byte[] kDate = hmacSha256(("AWS4" + secretAccessKey).getBytes(StandardCharsets.UTF_8), dateStamp);
    byte[] kRegion = hmacSha256(kDate, "auto");
    byte[] kService = hmacSha256(kRegion, "s3");
    byte[] kSigning = hmacSha256(kService, "aws4_request");
    String signature = HexFormat.of().formatHex(hmacSha256(kSigning, stringToSign));
    String auth =
        "AWS4-HMAC-SHA256 Credential="
            + accessKeyId
            + "/"
            + credentialScope
            + ", SignedHeaders="
            + signedHeaders
            + ", Signature="
            + signature;

    HttpRequest.Builder req =
        HttpRequest.newBuilder(URI.create(base.getScheme() + "://" + host + canonicalUri))
            .timeout(Duration.ofSeconds(120))
            .PUT(HttpRequest.BodyPublishers.ofByteArray(body))
            .header("Authorization", auth);
    for (var entry : headers.entrySet()) {
      if (!"host".equals(entry.getKey())) {
        req.header(entry.getKey(), entry.getValue());
      }
    }

    try {
      HttpResponse<String> response = http.send(req.build(), HttpResponse.BodyHandlers.ofString());
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        throw new IOException(
            "R2 PUT " + key + " failed: HTTP " + response.statusCode() + " " + response.body());
      }
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw new IOException("R2 upload interrupted for " + key, interrupted);
    }
  }

  private static String trimSlashes(String value) {
    if (value == null) return "";
    String s = value.trim();
    while (s.endsWith("/")) s = s.substring(0, s.length() - 1);
    return s;
  }

  private static String encodeS3Path(String path) {
    return Arrays.stream(path.split("/"))
        .map(seg -> URLEncoder.encode(seg, StandardCharsets.UTF_8).replace("+", "%20"))
        .collect(Collectors.joining("/"));
  }

  private static String sha256Hex(String text) {
    try {
      return HexFormat.of()
          .formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  private static byte[] hmacSha256(byte[] key, String data) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(key, "HmacSHA256"));
      return mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }
}
