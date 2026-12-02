# Deleted branches (2026-12-02)

Branches removed in the 2026-12-02 cleanup (Josh #1379). Each was either fully
merged into its repo's main branch ("merged": `git merge-base --is-ancestor`)
or had every commit patch-equivalent to one already in main ("patch-equivalent":
`git cherry` all "-"). Nothing here had unmerged work.

Restore: `git branch <name> <sha>` in the repo (for a remote branch, then
`git push origin <name>`).

| repo | branch | local/remote | tip SHA | reason | date |
|------|--------|--------------|---------|--------|------|
| night-roll-daw | seamdrag | local | b58127d8527f69ea72ccc0abcc57831af42de167 | merged into origin/main | 2026-12-02 |
| night-roll-daw | web-clear-chat-far | local | 3477cf05c52dd1f00dc90c2b6b3487d026342013 | merged into origin/main | 2026-12-02 |
| night-roll-daw | midi-input | local | b05d30c44d22de132696506ab980f400206d1c32 | merged into origin/main | 2026-12-02 |
| night-roll-daw | worktree-agent-a0e970fd534fed127 | local | b43694af1b7da95c08d16e97fc8fa14ac61d43dc | merged into origin/main | 2026-12-02 |
| night-roll-daw | worktree-agent-a8022dc0f91ec9329 | local | b43694af1b7da95c08d16e97fc8fa14ac61d43dc | merged into origin/main | 2026-12-02 |
| night-roll-daw | worktree-agent-aea4681db0912a4f4 | local | 9b498f2d8a0dc20b700942196a382ffbf17c4b2d | merged into origin/main | 2026-12-02 |
| night-roll-daw | midi-input | remote | 0165a0b478553de1d213d6df9578f224c1c90d17 | patch-equivalent to origin/main | 2026-12-02 |
| night-roll-ipad | f1140 | local | a0c68329420936dd4dbe5942a18f1b752617976e | merged into master | 2026-12-02 |
| night-roll-ipad | fix-1021 | local | 738d83ffc4c7b905031ab56d072251c059c55a56 | merged into master | 2026-12-02 |
| night-roll-ipad | fix-1134 | local | 3a1308b5beb06ea943ce45ccf2d5efe2b0b1c513 | merged into master | 2026-12-02 |
| night-roll-ipad | nr-zoom | local | 27bebc5922be7ecef3ba1e76dc539b5e0656b369 | merged into master | 2026-12-02 |
| night-roll-guitar | ab-loop | local | 16dbf81a43d68864c2749f9ba6cebfc6db19e187 | merged into origin/main | 2026-12-02 |
| night-roll-guitar | backing-toolong | local | 2ed2fa56ac981a66135eb039305f86c6b2cf03c3 | merged into origin/main | 2026-12-02 |
| night-roll-guitar | bend-curve | local | 19c3ed5b12a4e0a91a2906d73b06e33ff8db3871 | merged into origin/main | 2026-12-02 |
| night-roll-guitar | chat-ticks-sync | local | 6cf79be1a81723048abc027fc66dd63b6d5153ed | merged into origin/main | 2026-12-02 |
| night-roll-guitar | highway-view | local | 12ecf0f9a22f8ef247155666b4610575b7651504 | merged into origin/main | 2026-12-02 |
| night-roll-guitar | inlay-styles | local | d5d7651a844040cd607184da63847be7d0d84f30 | merged into origin/main | 2026-12-02 |
| night-roll-guitar | install-warning | local | 800662a035119fac246919f7c1baeeaecaf1cef6 | merged into origin/main | 2026-12-02 |
| night-roll-guitar | normal-grading | local | 71a4ab493555be470e2ffa8e9c5a8ba2b98675b4 | merged into origin/main | 2026-12-02 |
| night-roll-guitar | one-stop | local | a9873183ab770e5ce1bdc85c57914a8915a93d27 | merged into origin/main | 2026-12-02 |
| night-roll-guitar | slides-int | local | 318ef3c12ca05e8b2e77a1473cb344518c874704 | merged into origin/main | 2026-12-02 |
| night-roll-guitar | wait-mode | local | 13ff90f94865fcf13c5a80dd8500d2fe4bd5a409 | merged into origin/main | 2026-12-02 |
| night-roll-guitar | ab-loop | remote | 16dbf81a43d68864c2749f9ba6cebfc6db19e187 | merged into origin/main | 2026-12-02 |
| night-roll-guitar | bend-curve | remote | 19c3ed5b12a4e0a91a2906d73b06e33ff8db3871 | merged into origin/main | 2026-12-02 |
| night-roll-tuner | mic-settings | local | 80966404b24978a21d617a11af2ecd139aec60b1 | merged into origin/main | 2026-12-02 |
| night-roll-tuner | mic-settings | remote | 80966404b24978a21d617a11af2ecd139aec60b1 | merged into origin/main | 2026-12-02 |
| claude-bridge | clear-chat-wip | local | 0ac26ae39df4a584bfb95c3c0d80e3c11f00f211 | patch-equivalent to origin/main | 2026-12-02 |
| claude-bridge | install-warning | local | 3a8b22f2bde2f14820d730b0491f4a2ddc2fd26b | merged into origin/main | 2026-12-02 |
| claude-bridge | ondevice-chatty | local | bf0a0ba2b84491d3235dd02818b65ac0ca0b6fc1 | merged into origin/main | 2026-12-02 |
| claude-bridge | ondevice-loop-guard | local | 0ff2ec5abcec3bf67ab48a4ddc9f38c1fcacab53 | merged into origin/main | 2026-12-02 |
| claude-bridge | push-asks | local | e130f63f6761db57f5a4c30da12b1c4486e4e1e8 | merged into origin/main | 2026-12-02 |
| claude-bridge | receipts | local | e465ab1031b475801dfda3bef9f413115303681d | merged into origin/main | 2026-12-02 |
| claude-bridge | sdk27-5057a99 | local | 2a21b5c205f361372e5318442130470e80ad6b97 | patch-equivalent to origin/main | 2026-12-02 |
| claude-bridge | ticks-uifix | local | 2adab8272d7c868b2ffc966983a28d47f7d5fae5 | merged into origin/main | 2026-12-02 |
| claude-bridge | vis-ai | local | 58a7b6e07c65e486aca3a0d94b410455f1678a51 | merged into origin/main | 2026-12-02 |
| claude-bridge | w6-3-bridgechat | local | 9471ae9e1d0e99a7e20f6fb9c75b53936bbe0975 | merged into origin/main | 2026-12-02 |
| claude-bridge | install-warning | remote | 3a8b22f2bde2f14820d730b0491f4a2ddc2fd26b | merged into origin/main | 2026-12-02 |
| claude-bridge | ondevice-chatty | remote | bf0a0ba2b84491d3235dd02818b65ac0ca0b6fc1 | merged into origin/main | 2026-12-02 |
| claude-bridge | ondevice-loop-guard | remote | 0ff2ec5abcec3bf67ab48a4ddc9f38c1fcacab53 | merged into origin/main | 2026-12-02 |
| claude-bridge | sdk27-5057a99 | remote | 2a21b5c205f361372e5318442130470e80ad6b97 | patch-equivalent to origin/main | 2026-12-02 |
| claude-bridge | w6-3-bridgechat | remote | 9471ae9e1d0e99a7e20f6fb9c75b53936bbe0975 | merged into origin/main | 2026-12-02 |
| night-roll-site | changelog | local | 765068c50a300682d0c00dfd207ac092bba91faf | merged into origin/main | 2026-12-02 |
| night-roll-site | changelog | remote | 765068c50a300682d0c00dfd207ac092bba91faf | merged into origin/main | 2026-12-02 |
| night-roll-ear | backing-toolong | local | 55780be5fc46f627e40138e385f97a1b5bafbded | merged into origin/main | 2026-12-02 |
| night-roll-ear | highway-view | local | 4edb5f3db5ca6a94757f32f60e751bb2cb401d2d | merged into origin/main | 2026-12-02 |
| night-roll-ear | showme-head-ignores-on | local | 964bff46f8b2f7a29f6b17f73ba6824a4a1090ec | merged into origin/main | 2026-12-02 |
| night-roll-ear | wait-mode | local | 4edb5f3db5ca6a94757f32f60e751bb2cb401d2d | merged into origin/main | 2026-12-02 |
