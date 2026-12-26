package com.example.permitmap.map;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;

import java.nio.file.Files;
import java.time.Duration;
import java.util.Map;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

@Tag(name = "전국 시간 재생", description = "현재 FE의 지역별 재생 데이터 API. DB에서 추출한 파일을 제공합니다.")
@RestController
@RequestMapping("/api/v1/map/playback/national")
public class NationalPlaybackController {
  private final NationalPlaybackService service;

  public NationalPlaybackController(NationalPlaybackService service) {
    this.service = service;
  }

  @Operation(summary = "재생 가능한 지역 목록 조회", description = "regions 배열의 id, name, bbox를 반환합니다. 이후 region 요청값에 이 목록의 id를 사용하세요.")
  @GetMapping("/regions")
  public Map<String, Object> regions() {
    return Map.of("regions", NationalPlaybackService.REGIONS);
  }

  @ApiResponse(responseCode = "200", description = "재생 메타데이터", content = @Content(mediaType = "application/json", schema = @Schema(implementation = NationalPlaybackService.Manifest.class)))
  @Operation(summary = "재생 데이터 manifest 조회", description = "버전, binaryUrl, 레코드 수, 기간 및 월별 집계를 반환합니다. 준비 중이면 Retry-After: 2와 503을 반환하므로 2초 뒤 재시도하세요.")
  @ApiResponse(responseCode = "503", description = "재생 파일 준비 중", content = @Content)
  @ApiResponse(responseCode = "404", description = "지원하지 않는 지역 ID", content = @Content)
  @GetMapping("/{region}/manifest.json")
  public ResponseEntity<?> manifest(@Parameter(description = "지역 목록 API에서 받은 지역 ID", example = "seoul") @PathVariable String region) {
    try {
      var manifest = service.manifest(region);
      if (manifest == null)
        return ResponseEntity.status(503)
            .header("Retry-After", "2")
            .cacheControl(CacheControl.noStore())
            .body(Map.of("status", "building", "message", "전국 재생 데이터를 준비 중입니다."));
      return ResponseEntity.ok()
          .cacheControl(CacheControl.noCache())
          .eTag("\"" + manifest.version() + "-" + manifest.generatedAt() + "\"")
          .body(manifest);
    } catch (IllegalArgumentException error) {
      return ResponseEntity.notFound().build();
    }
  }

  @ApiResponse(responseCode = "200", description = "재생 파일", content = @Content(mediaType = "application/octet-stream", schema = @Schema(type = "string", format = "binary")))
  @Operation(summary = "버전별 재생 바이너리 다운로드", description = "manifest의 binaryUrl을 그대로 사용하세요. JSON이 아닌 레코드당 16바이트의 바이너리입니다. 버전별 파일은 365일 캐시할 수 있습니다.")
  @ApiResponse(responseCode = "400", description = "잘못된 버전 형식 또는 지역", content = @Content)
  @ApiResponse(responseCode = "404", description = "해당 버전 파일 없음. manifest 재조회 필요", content = @Content)
  @GetMapping(value = "/{region}/events.bin", produces = MediaType.APPLICATION_OCTET_STREAM_VALUE)
  public ResponseEntity<?> events(@Parameter(description = "지역 목록 API에서 받은 지역 ID", example = "seoul") @PathVariable String region, @Parameter(description = "manifest에서 받은 version. 예시 대신 실제 반환값을 사용하세요", example = "0123456789abcdef") @RequestParam("v") String version) {
    try {
      var path = service.binaryPath(region, version);
      if (!Files.exists(path)) return ResponseEntity.notFound().build();
      return ResponseEntity.ok()
          .cacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable())
          .eTag("\"" + version + "\"")
          .body(new FileSystemResource(path));
    } catch (IllegalArgumentException error) {
      return ResponseEntity.badRequest().build();
    }
  }

  @ApiResponse(responseCode = "200", description = "최근 12개월 재생 파일", content = @Content(mediaType = "application/octet-stream", schema = @Schema(type = "string", format = "binary")))
  @Operation(summary = "버전별 최근 12개월 재생 바이너리 다운로드", description = "초기 진입 경량화용 최근 12개월 16바이트 바이너리입니다. 버전별 파일은 365일 캐시할 수 있습니다.")
  @ApiResponse(responseCode = "400", description = "잘못된 버전 형식 또는 지역", content = @Content)
  @ApiResponse(responseCode = "404", description = "해당 버전 파일 없음. manifest 재조회 필요", content = @Content)
  @GetMapping(value = "/{region}/events-recent.bin", produces = MediaType.APPLICATION_OCTET_STREAM_VALUE)
  public ResponseEntity<?> recentEvents(
      @Parameter(description = "지역 목록 API에서 받은 지역 ID", example = "seoul") @PathVariable String region,
      @Parameter(description = "manifest에서 받은 version", example = "0123456789abcdef") @RequestParam("v") String version) {
    try {
      var path = service.recentBinaryPath(region, version);
      if (!Files.exists(path)) return ResponseEntity.notFound().build();
      return ResponseEntity.ok()
          .cacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable())
          .eTag("\"" + version + "-recent\"")
          .body(new FileSystemResource(path));
    } catch (IllegalArgumentException error) {
      return ResponseEntity.badRequest().build();
    }
  }
}
