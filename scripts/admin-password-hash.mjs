import { randomBytes, scryptSync } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

if (!process.stdin.isTTY) {
  console.error("대화형 터미널에서 실행해 주세요.");
  process.exitCode = 1;
} else {
  const muted = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const prompt = createInterface({ input: process.stdin, output: muted, terminal: true });
  async function read(label) {
    process.stdout.write(label);
    const input = await prompt.question("");
    process.stdout.write("\n");
    return input;
  }
  try {
    const password = await read("최고관리자 비밀번호 (16~128자): ");
    const confirmation = await read("비밀번호 확인: ");
    if (password.length < 16 || password.length > 128 || password !== confirmation) {
      console.error("비밀번호 길이 또는 확인 입력을 확인해 주세요.");
      process.exitCode = 1;
    } else {
      const salt = randomBytes(16).toString("hex");
      console.log(`LIVEBOOST_ADMIN_PASSWORD_HASH=${salt}:${scryptSync(password, salt, 64).toString("hex")}`);
    }
  } finally {
    prompt.close();
  }
}
