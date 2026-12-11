import nextConfig from "eslint-config-next"

// `.claude/worktrees/` son copias temporales del repo que crean los agentes de
// trabajo: no son parte del producto y duplicaban cada error del lint.
const eslintConfig = [...nextConfig, { ignores: [".claude/worktrees/**"] }]

export default eslintConfig
