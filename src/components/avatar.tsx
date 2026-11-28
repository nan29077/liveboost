import Image from "next/image";
import { avatars, validAvatar } from "@/lib/avatars";

export function Avatar({ id, size = 38 }: { id?: number; size?: number }) {
  if (!validAvatar(id)) return null;
  return <Image className="profile-avatar" src={`/avatars/${id}.webp`} alt="" width={size} height={size} />;
}

export function AvatarPicker({ value, onChange }: { value: number; onChange: (id: number) => void }) {
  return <fieldset className="avatar-picker">
    <legend>프로필 캐릭터</legend>
    <div className="avatar-options">{avatars.map((name, index) => {
      const id = index + 1;
      return <label key={name} className="avatar-option">
        <input type="radio" name="avatar" value={id} checked={value === id} onChange={() => onChange(id)} />
        <Avatar id={id} size={52} /><span>{name}</span>
      </label>;
    })}</div>
  </fieldset>;
}
