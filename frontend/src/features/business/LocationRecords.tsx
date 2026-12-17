import popupStyles from "./MapPopup.module.css";
import cardStyles from "../../ui/MapCard.module.css";
import statusStyles from "./BusinessStatus.module.css";
import { useEffect, useState } from "react";
import { ChevronRight, MapPin, X } from "lucide-react";
import {
  businessCategoryDisplay,
  businessLifecycle,
  businessLifecycleLabel,
  fetchBusiness,
} from "../../data/business";
import type { Business } from "../../data/business";
import { formatAddress, formatCount, formatDate } from "../../lib/format";

const PAGE_SIZE = 10;
export default function LocationRecords({
  preview,
  hidden,
  ids,
  onSelect,
  onClose,
}: {
  ids: number[];
  preview: boolean;
  hidden: boolean;
  onSelect: (id: number) => void;
  onClose: () => void;
}) {
  const [page, setPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    page: number;
    attempt: number;
    rows: (Business | null)[];
  } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all(
      ids
        .slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
        .map((id) => fetchBusiness(id, controller.signal).catch(() => null)),
    ).then((rows) => {
      if (!controller.signal.aborted) setResult({ page, attempt, rows });
    });
    return () => controller.abort();
  }, [ids, page, attempt]);
  const rows = result?.page === page && result.attempt === attempt ? result.rows : null;
  return (
    <article
      className={`${popupStyles.detail} ${popupStyles["location-records"]} ${cardStyles.surface} dn-glass-strong`}
      inert={preview}
      hidden={hidden}
      role={preview ? "tooltip" : undefined}
      aria-label="같은 위치의 기록"
    >
      <div className={cardStyles.top}>
        <MapPin aria-hidden="true" />
        <span className={`${popupStyles["location-label"]} dn-num`}>
          같은 위치의 기록 {formatCount(ids.length)}건
        </span>
        <button
          className={`dn-iconbtn ${cardStyles.close}`}
          aria-label="목록 닫기"
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      <h2 className={popupStyles["location-address"]}>
        {formatAddress(
          rows?.find((row) => row)?.roadAddress ||
            rows?.find((row) => row)?.lotAddress ||
            "같은 좌표의 기록",
        )}
      </h2>
      <p className={popupStyles["detail-note"]}>층·호실이나 영업 시기가 다를 수 있습니다.</p>
      {!rows ? (
        <p className={popupStyles["detail-note"]} role="status">
          기록을 불러오는 중…
        </p>
      ) : (
        <>
          <ul className={`${popupStyles["location-record-list"]} dn-scroll`}>
            {rows.map((business, index) => (
              <li key={ids[page * PAGE_SIZE + index]}>
                {business ? (
                  <button className={popupStyles.result} onClick={() => onSelect(business.id)}>
                    <i
                      className={
                        business.closedAt ? statusStyles["mark-close"] : statusStyles["mark-open"]
                      }
                      role="img"
                      aria-label={business.closedAt ? "폐업" : "폐업 기록 없음"}
                    />
                    <span className={popupStyles["result-body"]}>
                      <span className={popupStyles["result-name"]}>{business.name}</span>
                      <span className="dn-num">
                        {(() => {
                          const cat = businessCategoryDisplay(business);
                          const tag = businessLifecycleLabel(businessLifecycle(business));
                          return (
                            <>
                              {cat.primary}
                              {cat.origin ? ` (${cat.origin})` : ""} ·{" "}
                              {formatDate(business.permittedAt) ?? "인허가일 없음"}
                              {business.closedAt && ` – ${formatDate(business.closedAt)}`}
                              {tag && ` · ${tag}`}
                            </>
                          );
                        })()}
                      </span>
                    </span>
                    <ChevronRight aria-hidden="true" />
                  </button>
                ) : (
                  <p className={popupStyles["detail-note"]} role="alert">
                    기록 #{ids[page * PAGE_SIZE + index]}을 불러오지 못했습니다.
                  </p>
                )}
              </li>
            ))}
          </ul>
          {rows.some((row) => !row) && (
            <button onClick={() => setAttempt((value) => value + 1)}>실패한 조회 다시 시도</button>
          )}
        </>
      )}
      {ids.length > PAGE_SIZE && (
        <nav className={popupStyles["location-pages"]} aria-label="기록 목록 페이지">
          <button disabled={page === 0} onClick={() => setPage((value) => value - 1)}>
            이전
          </button>
          <span aria-live="polite">
            {page + 1} / {Math.ceil(ids.length / PAGE_SIZE)}
          </span>
          <button
            disabled={(page + 1) * PAGE_SIZE >= ids.length}
            onClick={() => setPage((value) => value + 1)}
          >
            다음
          </button>
        </nav>
      )}
    </article>
  );
}
