"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Radio } from "lucide-react";
import { platforms } from "@/lib/catalog";
import type { Channel, Workspace } from "@/lib/workspace";
import { PlatformOptions } from "./account";
import { Avatar, AvatarPicker } from "./avatar";
import { Empty, Heading, type Update } from "./ui";

export function SellerProfile({ user, busy, update }: { user: NonNullable<Workspace["user"]>; busy: boolean; update: Update }) {
  const [selected, setSelected] = useState(user.platforms);
  const [avatar, setAvatar] = useState(user.avatar ?? 1);
  const agency = user.role === "agency";

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    await update({ ...fields, action: "updateProfile", platforms: selected, avatar }, { success: "프로필을 저장했어요." });
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (await update({ ...Object.fromEntries(new FormData(form)), action: "changePassword" }, { success: "비밀번호를 변경했어요. 다른 기기에서는 다시 로그인해 주세요." })) form.reset();
  }

  return <>
    <Heading title="내 정보" description={agency ? "셀러 광고를 운영하는 에이전시의 프로필과 비밀번호를 관리하세요." : "광고를 신청할 때 사용할 셀러 정보와 방송 플랫폼을 관리하세요."}>
      {!agency && <Link className="button soft" href="/channels">내 방송 채널 관리</Link>}
    </Heading>
    <div className="dash-grid">
      <form className="card panel wide stack" onSubmit={saveProfile}>
        <div className="panel-head"><h2>{agency ? "에이전시 프로필" : "셀러 프로필"}</h2><Avatar id={avatar} size={56} /></div>
        <dl className="receipt">
          <div><dt>이메일</dt><dd>{user.email}</dd></div>
          <div><dt>계정 유형</dt><dd>{agency ? "에이전시" : "라이브셀러"}{user.demo ? " (테스트 계정)" : ""}</dd></div>
          {user.agencyName && <div><dt>소속 에이전시</dt><dd>{user.agencyName}</dd></div>}
        </dl>
        <label>{agency ? "에이전시 이름" : "셀러 이름"}<input name="name" defaultValue={user.name} autoComplete="organization" maxLength={80} required /></label>
        <AvatarPicker value={avatar} onChange={setAvatar} />
        {!agency && <PlatformOptions selected={selected} onChange={setSelected} otherPlatform={user.otherPlatform} />}
        <button className="button primary" disabled={busy || (!agency && selected.length === 0)}>프로필 저장</button>
      </form>
      {!user.demo && <form className="card panel stack" onSubmit={changePassword}>
        <h2>비밀번호 변경</h2>
        <p className="subtle">비밀번호를 변경하면 다른 기기와 브라우저에서 다시 로그인해야 해요.</p>
        <label>현재 비밀번호<input name="currentPassword" type="password" autoComplete="current-password" maxLength={128} required /></label>
        <label>새 비밀번호<input name="newPassword" type="password" autoComplete="new-password" minLength={10} maxLength={128} required /></label>
        <label>새 비밀번호 확인<input name="confirmPassword" type="password" autoComplete="new-password" minLength={10} maxLength={128} required /></label>
        <button className="button primary" disabled={busy}>비밀번호 변경</button>
      </form>}
    </div>
  </>;
}

function ChannelForm({ channel, busy, update, onClose }: { channel?: Channel; busy: boolean; update: Update; onClose: () => void }) {
  const [platform, setPlatform] = useState(channel?.platform ?? "");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (await update({ ...fields, action: "saveChannel", id: channel?.id }, { success: "방송 채널을 저장했어요." })) onClose();
  }
  return <form className="card panel stack" onSubmit={save}>
    <h2>{channel ? "방송 채널 수정" : "방송 채널 등록"}</h2>
    <label>채널 이름<input name="name" defaultValue={channel?.name} placeholder="예: 뷰티 특가 채널" maxLength={80} required /></label>
    <PlatformField platform={platform} onChange={setPlatform} otherPlatform={channel?.otherPlatform} />
    <label>채널 또는 쇼핑 페이지 주소<input type="url" name="url" defaultValue={channel?.url} placeholder="https://" maxLength={2048} required /></label>
    <div className="button-row">
      <button className="button primary" disabled={busy}>채널 저장</button>
      <button className="button outline" type="button" onClick={onClose}>닫기</button>
    </div>
  </form>;
}

export function PlatformField({ platform, onChange, otherPlatform }: { platform: string; onChange: (platform: string) => void; otherPlatform?: string }) {
  return <>
    <label>방송 플랫폼<select name="platform" value={platform} onChange={(event) => onChange(event.target.value)} required>
      <option value="">플랫폼을 선택하세요</option>{platforms.map((item) => <option key={item}>{item}</option>)}
    </select></label>
    {platform === "기타" && <label>기타 플랫폼 이름<input name="otherPlatform" defaultValue={otherPlatform} maxLength={100} required /></label>}
  </>;
}

export function SellerChannels({ channels, busy, update }: { channels: Channel[]; busy: boolean; update: Update }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const channel = channels.find(({ id }) => id === editing);
  return <>
    <Heading title="방송 채널" description="광고에서 고객을 안내할 채널을 저장하세요. 방송을 홍보할 때 저장한 플랫폼과 주소를 불러올 수 있어요.">
      <button className="button primary" onClick={() => setEditing("new")}>채널 등록</button>
    </Heading>
    <div className="stack">
      {(channel || editing === "new") && <ChannelForm key={editing} channel={channel} busy={busy} update={update} onClose={() => setEditing(null)} />}
      {channels.length === 0 && !editing && <Empty icon={Radio} title="등록한 방송 채널이 없어요">
        <button className="button soft" onClick={() => setEditing("new")}>첫 채널 등록</button>
      </Empty>}
      {channels.map((item) => <article key={item.id} className="card panel stack">
        <div className="panel-head"><h2>{item.name}</h2><span className="status">{item.otherPlatform || item.platform}</span></div>
        <a className="inline-link" href={item.url} target="_blank" rel="noreferrer">채널 열기</a>
        <div className="button-row">
          <Link className="button primary compact" href={`/apply?channel=${item.id}`}>이 채널로 광고 신청</Link>
          <button className="button soft compact" onClick={() => setEditing(item.id)}>수정</button>
          <button className="button outline compact" onClick={() => setRemoving(item.id)}>삭제</button>
        </div>
        {removing === item.id && <div className="summary-box stack">
          <strong>저장한 채널을 삭제할까요?</strong><p>이미 접수한 광고의 방송 정보는 보관돼요.</p>
          <div className="button-row">
            <button className="button primary compact" disabled={busy} onClick={async () => {
              if (await update({ action: "removeChannel", id: item.id }, { success: "저장한 채널을 삭제했어요." })) {
                setRemoving(null);
                if (editing === item.id) setEditing(null);
              }
            }}>채널 삭제</button>
            <button className="button outline compact" onClick={() => setRemoving(null)}>돌아가기</button>
          </div>
        </div>}
      </article>)}
    </div>
  </>;
}
