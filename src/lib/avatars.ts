export const avatars = ["토끼", "강아지", "고양이", "여우", "북극곰", "판다", "코알라", "쿼카", "레서판다", "수달", "사자", "호랑이", "아기사슴", "기린", "코끼리", "플라밍고", "펭귄", "오리", "올빼미", "잉꼬", "양", "알파카", "햄스터", "다람쥐", "고슴도치", "물범", "돌고래", "아홀로틀", "거북이", "개구리"] as const;

export function validAvatar(id: unknown): id is number {
  return typeof id === "number" && Number.isInteger(id) && id >= 1 && id <= avatars.length;
}
