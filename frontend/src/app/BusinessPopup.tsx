import { useEffect, useRef } from "react";
import type { Map as LibreMap } from "maplibre-gl";
import type { useBusinessSelection } from "./useBusinessSelection";
import popupStyles from "../features/business/MapPopup.module.css";
import { popupLeft, POPUP_WIDTH } from "../ui/popupPosition";
import cardStyles from "../ui/MapCard.module.css";
import { useScrollFade } from "../ui/useScrollFade";
import LocationRecords from "../features/business/LocationRecords";
import BusinessStatus from "../features/business/BusinessStatus";
import SiteHistorySection from "../features/business/SiteHistorySection";
import { formatAddress, formatDate } from "../lib/format";
import {
  businessCategoryDisplay,
  businessLifecycle,
  businessLifecycleLabel,
  located,
} from "../data/business";
import { ArrowUpRight, ChevronLeft, X } from "lucide-react";

type Props = ReturnType<typeof useBusinessSelection>["popup"] & { mapInstance: LibreMap | null };

export default function BusinessPopup({
  mapInstance,
  selectionPopup,
  hoverPoint,
  selected,
  isPinned,
  listTop,
  setListTop,
  locationIds,
  selectId,
  clearSelection,
  backToList,
}: Props) {
  const detailBodyRef = useRef<HTMLDivElement>(null);
  useScrollFade(detailBodyRef, [selected?.id, isPinned]);
  useEffect(() => {
    if (detailBodyRef.current) detailBodyRef.current.scrollTop = 0;
  }, [selected?.id]);

  const mapWidth = mapInstance?.getContainer().clientWidth ?? 400;
  const popupWidth = Math.min(POPUP_WIDTH, Math.max(0, mapWidth - 16));
  const popupHeight = mapInstance?.getContainer().clientHeight ?? 600;
  // Keep the header in place when an upward-opening list changes to a shorter detail.
  const above = hoverPoint && hoverPoint.y > popupHeight / 2;
  const detailTop = above && selected && locationIds.length > 1 ? listTop : null;

  return (
    <div
      ref={selectionPopup}
      className={`${popupStyles["selection-popup"]}${hoverPoint ? ` ${popupStyles["is-positioned"]}` : ""}${isPinned ? "" : ` ${popupStyles["is-hover"]}`}`}
      style={
        hoverPoint
          ? {
              left: popupLeft(hoverPoint.x, popupWidth, mapWidth),
              top: detailTop ?? (above ? Math.max(8, hoverPoint.y - 14) : hoverPoint.y + 14),
              width: popupWidth,
              maxHeight: Math.max(
                0,
                Math.min(
                  420,
                  detailTop !== null
                    ? popupHeight - detailTop - 8
                    : above
                      ? hoverPoint.y - 22
                      : popupHeight - hoverPoint.y - 22,
                ),
              ),
              transform: above && detailTop === null ? "translateY(-100%)" : undefined,
            }
          : undefined
      }
    >
      {locationIds.length > 1 && (
        <LocationRecords
          key={locationIds.join(",")}
          ids={locationIds}
          preview={!isPinned}
          hidden={!!selected}
          onSelect={(id) => {
            if (above && selectionPopup.current) {
              setListTop(Math.max(8, hoverPoint.y - 14 - selectionPopup.current.offsetHeight));
            }
            void selectId(id);
          }}
          onClose={clearSelection}
        />
      )}
      {selected && (
        <article
          className={`${popupStyles.detail} ${cardStyles.surface} dn-raised`}
          inert={!isPinned}
          role={isPinned ? undefined : "tooltip"}
          aria-label="인허가 상세"
        >
          <div className={popupStyles["detail-header"]}>
            {locationIds.length > 1 && (
              <button className={popupStyles["location-back"]} onClick={backToList}>
                <ChevronLeft aria-hidden="true" />
                같은 위치의 기록 {locationIds.length}건
              </button>
            )}
            <button
              className={`dn-iconbtn ${cardStyles.close}`}
              aria-label="상세 닫기"
              onClick={clearSelection}
            >
              <X aria-hidden="true" />
            </button>
            {(() => {
              const cat = businessCategoryDisplay(selected);
              const life = businessLifecycle(selected);
              const lifeLabel = businessLifecycleLabel(life);
              return (
                <div className={popupStyles["detail-top"]}>
                  <BusinessStatus closedAt={selected.closedAt} />
                  <span className={popupStyles.eyebrow} title={cat.origin ?? undefined}>
                    {cat.primary}
                  </span>
                  {lifeLabel && <span className="dn-tag is-flat">{lifeLabel}</span>}
                </div>
              );
            })()}
          </div>
          <div
            ref={detailBodyRef}
            className={`${popupStyles["detail-body"]} dn-scroll dn-scroll-fade`}
          >
            <h2 className={cardStyles.title}>{selected.name}</h2>
            <p className={cardStyles.address}>
              {formatAddress(selected.roadAddress || selected.lotAddress || "주소 정보 없음")}
            </p>
            <dl className="dn-num">
              {(() => {
                const cat = businessCategoryDisplay(selected);
                return cat.origin ? (
                  <div>
                    <dt>원천 신고</dt>
                    <dd>{cat.origin}</dd>
                  </div>
                ) : null;
              })()}
              <div>
                <dt>인허가일</dt>
                <dd className={selected.permittedAt ? undefined : popupStyles["is-missing"]}>
                  {formatDate(selected.permittedAt) ?? "기록 없음"}
                </dd>
              </div>
              <div>
                <dt>폐업일</dt>
                <dd className={selected.closedAt ? undefined : popupStyles["is-missing"]}>
                  {formatDate(selected.closedAt) ?? "기록 없음"}
                </dd>
              </div>
            </dl>
            {businessCategoryDisplay(selected).brandReclassified && (
              <p className={popupStyles["detail-note"]}>
                상호 브랜드 기준으로 편의점으로 분류했으며, 원천 신고 업태를 함께 표기합니다.
              </p>
            )}
            {(() => {
              const life = businessLifecycle(selected);
              if (life === "TEMPORARY")
                return (
                  <p className={popupStyles["detail-note"]}>
                    45일 이하 단기 폐업 또는 한시적 영업 표기 기록입니다. 동별 회전율·생존율
                    집계에서는 제외됩니다.
                  </p>
                );
              if (life === "SAME_DAY_CANCEL")
                return (
                  <p className={popupStyles["detail-note"]}>
                    인허가일과 같은 날 폐업(서류 정정·취소 추정) 기록으로 동별 집계에서 제외됩니다.
                  </p>
                );
              return null;
            })()}
            {!located(selected) && (
              <p className={popupStyles["detail-note"]}>
                좌표가 없어 지도 위치를 표시할 수 없습니다.
              </p>
            )}
            <SiteHistorySection
              key={selected.id}
              businessId={selected.id}
              enabled={isPinned}
              onSelectBusiness={(id) => void selectId(id)}
            />
            {selected.sourceUrl && (
              <a href={selected.sourceUrl} target="_blank" rel="noreferrer">
                원천 데이터 보기
                <ArrowUpRight aria-hidden="true" />
              </a>
            )}
          </div>
        </article>
      )}
    </div>
  );
}
