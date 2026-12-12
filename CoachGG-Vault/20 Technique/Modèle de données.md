---
tags: [technique, données]
code: prisma/schema.prisma
---
# Modèle de données

~65 modèles Prisma, ~30 migrations (depuis `20261108203708_init`).

## Comptes
`User` · `Session` · `PasswordResetToken` · `PlayerProfile` · `GameIdentity` · `Device` · `DevicePairingCode` · `PushSubscription`

## Matchs et scores
`Match` (source MANUAL / RIOT_API / DEMO) · `MatchParticipant` · `MatchStatistics` (`null` = non disponible) · `ScoreVersion` · `PerformanceScore` · `RankSnapshot` → [[Note CoachGG et MVP]]

## Vidéo et analyse
`Recording` · `Clip` · `AnalysisJob` · `Observation` · `Recommendation` · `VideoAnnotation` · `AnalysisFeedback` · `GroundTruthEvent` · `VideoComment` · `WatchSession` → [[Pipeline vidéo]], [[Annotations et moments]]

## Social
`Team` · `TeamMembership` · `TeamInvitation` · `TeamEmailInvite` · `TeamMatchReport` · `SharePermission` · `Goal` · `Notification` · `Teammate` · `PeerVote` · `Friendship` → [[Social - amis, groupes, MVP]]

## Communauté et fun
`CommunityPost` · `CommunityComment` · `CommunityLike` · `CommunityReport` · `FunChallenge` · `Challenge` · `QuizResult` · `StreamOverlay` → [[Communauté]]

## Coach
`CoachThread` · `CoachMessage` → [[Coach conversationnel]]

## Riot / méta
`RiotMatchCache` · `MetaMatch` · `MetaPatch` · `MetaChampionStat` · `MetaBan` · `MetaItemStat` · `MetaRunePage` · `MetaMatchup` · `MetaChoice` · `MetaPlayerChampion` · `MetaBenchmark` · `MetaLaneStat` · `ScoutReport` · `MatchupNote` · `Scrim` · `DraftPlan` → [[Explorer et méta]]

## Divers
`AppState` · `ErrorEvent`

> [!tip] Traçabilité
> Chaque analyse garde source, `analysisVersion`, statut, horodatages et provenance `MANUAL`/`AUTOMATIC`.
