import { statusLabel, type Campaign } from "@/lib/workspace";
import { fullDate } from "./ui";

export function CampaignHistory({ campaign, admin = false }: { campaign: Campaign; admin?: boolean }) {
  if (!campaign.history.length) return null;
  return <div className="stack">
    <h3>광고 진행 기록</h3>
    <ul className="timeline">{campaign.history.map((event) => {
      const label = event.action === "status" ? statusLabel[event.status]
        : event.action === "edited" ? "신청 내용 수정" : event.action === "quotePaid" ? "견적 광고비 예치" : "성과 업데이트";
      return <li key={event.id}>
        <time dateTime={event.createdAt}>{fullDate(event.createdAt)}</time>
        <div><strong>{label}</strong>
          {event.message && <span>{event.message}</span>}
          {admin && event.actor && <span>처리자 · {event.actor}</span>}
          {admin && event.internalNote && <span>관리자 메모 · {event.internalNote}</span>}
        </div>
      </li>;
    })}</ul>
  </div>;
}
