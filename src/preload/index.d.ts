import type { LiveWatchApi } from '../shared/live-watch'
import type { RewardInboxApi } from '../shared/reward-inbox'
import type { PCashBetsApi } from '../shared/pcash-bets'
import type { CommunityDirectoryApi } from '../shared/community-directory'
import type { CommunityMembershipApi } from '../shared/community-membership'
import type { PartnerServersApi, CommunityChatApi } from '../shared/partner-community'
import type { PartnerBrandingApi } from '../shared/partner-branding'
import type { AdminDemosApi } from '../shared/admin-demos'
import type { AuthApi } from '../shared/auth'
import type { AntiCheatApi } from '../shared/anti-cheat'
import type { DailyQuestsApi } from '../shared/daily-quests'
import type { MatchmakingApi } from '../shared/matchmaking'
import type { WindowApi } from '../shared/window'
import type { ModelApi } from '../shared/models'
import type { PartyApi } from '../shared/party'
import type { FriendsApi } from '../shared/friends'
import type { GameSettingsApi } from '../shared/game-settings'
import type { LegacyGameApi } from '../shared/legacy-game'
import type { MatchHistoryApi } from '../shared/match-history'
import type { ReplayViewerApi } from '../shared/replay-viewer'
import type { SkinsApi } from '../shared/skins'
import type { UpdaterApi } from '../shared/updater'
import type { LeaderboardApi } from '../shared/leaderboard'
import type { NewsApi } from '../shared/news'
import type { RedeemCodesApi } from '../shared/redeem-codes'
import type { DiagnosticLogsApi } from '../shared/diagnostic-logs'
import type { OperationsApi } from '../shared/operations'
import type { CustomGamesApi } from '../shared/custom-games'

declare global {
  interface Window {
    api: {
      adminDemos?: AdminDemosApi
      pCashBets: PCashBetsApi
      partnerServers: PartnerServersApi
      communityChat: CommunityChatApi
      partnerBranding: PartnerBrandingApi
      communityDirectory: CommunityDirectoryApi
      communityMembership: CommunityMembershipApi
      auth: AuthApi
      antiCheat: AntiCheatApi
      cases: import('../shared/cases').CasesApi
      rewards: RewardInboxApi
      dailyQuests: DailyQuestsApi
      customGames: CustomGamesApi
      friends: FriendsApi
      gameSettings: GameSettingsApi
      legacyGame: LegacyGameApi
      leaderboard: LeaderboardApi
      matchmaking: MatchmakingApi
      matchHistory: MatchHistoryApi
      replayViewer: ReplayViewerApi
      liveWatch: LiveWatchApi
      news: NewsApi
      operations: OperationsApi
      redeemCodes: RedeemCodesApi
      skins: SkinsApi
      models: ModelApi
      party: PartyApi
      updater: UpdaterApi
      window: WindowApi
      diagnosticLogs: DiagnosticLogsApi
    }
  }
}
