// 클라이언트를 빌드해 패키지의 public/으로 번들하고, 루트 README를 패키지에 복사한다.
import { execSync } from "node:child_process";
import { cpSync, rmSync, existsSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const agentDir = dirname(dirname(fileURLToPath(import.meta.url)));
const clientDir = join(agentDir, "..", "client");
const rootReadme = join(agentDir, "..", "README.md");

if (!existsSync(join(clientDir, "node_modules"))) {
  execSync("npm install", { cwd: clientDir, stdio: "inherit" });
}
execSync("npm run build", { cwd: clientDir, stdio: "inherit" });

rmSync(join(agentDir, "public"), { recursive: true, force: true });
cpSync(join(clientDir, "dist"), join(agentDir, "public"), { recursive: true });
copyFileSync(rootReadme, join(agentDir, "README.md"));
console.log("bundle-client: client/dist → agent/public, README.md 복사 완료");
