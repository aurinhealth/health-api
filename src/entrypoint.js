import {initialImport,recentDashboardImport} from './account-sync.js';
import { countOpsEvent, routeName, sendDailyOpsReport, withOpsScope } from "./ops-report.js";
import { elapsed, serverTiming, slowness, timed } from "./request-timing.js";
import { batchingD1 } from "./d1-batch.js";
import { trainingSetup } from './onboarding.js';
import { BROKEN_WORDS, stationList } from './gym-equipment.js';
import { subscriptionStatus, assertAIAccess, plansUnlocked, assertPlanAccess, paywallOn } from './subscription.js';
import { claimCoachMessage, claimFreeReply, recordCoachMessage, releaseCoachMessage } from './coach-allowance.js';
import { DATA_INTENTS, dataAnswer, dataAnswerText, dataQuestion, dataRange } from './coach-data-answers.js';
import { takeChipAnswer, giveChipBack, questionChips } from './coach-questions.js';
import { buildNutrients, buildNutrientDetail, buildNutrientHistory, loadNutrientRows, nutrientFavorites, saveNutrientFavorites, microTop, FREE_KEYS } from './micronutrients.js';
import { listRecipes, saveRecipe, deleteRecipe } from './personal-recipes.js';
import {deletePersonalFood} from './personal-foods.js';
import {retryWorkoutExports,syncLocalWorkout,completeLocalWorkout,storeLocalEvent,localWorkout,restoreLocalWorkout,gymEventOn} from './local-workouts.js';
import {heartRateWindow,heartRateKcal,watchWorkoutIn} from './manual-heart-rate.js';
import {latestStoredWeight} from './athlete-weight.js';
import {runRaceSeconds,rideRace,runEstimates,rideEstimates,goalVerdict,goalCheck} from './race-estimate.js';
import app from "./strength-gateway.js";
import { buildCoachCouncil } from "./coach-engine.js";
import { connectionStatus } from "./connections.js";
import { saveSourcePriority } from "./source-priority.js";
import { connectionEnvironment, saveConnectionSecret, deleteConnectionSecret, missingProviders, backfillConnectionAccounts } from "./connection-secrets.js";
import { withIntervalsSleep, intervalsWellness } from './intervals-sleep.js';
import { dayVerdict } from './day-verdict.js';
import { relocalizeGymPlans } from "./gym-language.js";
import { markGymForMorning } from "./gym-morning.js";
import { buildStrengthContext, d1WeightTrend } from './strength-context.js';
import { cached, cachedOnly, keepCached, forgetCached, bumpCacheVersion, cacheVersion, FOOD_WRITE, UNCHANGED_HEADER, closedDay, CLOSED_DAY_TTL_SECONDS } from './api-cache.js';
import { manualPairs } from './manual-pairs.js';
import { activityDetail, rideIntervals } from './activity-detail.js';
import { watchDetail, withWatch } from './watch-detail.js';
import {googleDashboard} from './google-dashboard.js';
import {applyEnergyBudget} from './energy-budget.js';
import { hasWeekChange, withWeekChange, withWeekChanges } from './food-week-change.js';
import {buildToday,todayUnavailable,todayWorkouts} from './app-today.js';
import {withIdempotency,requestIdOf,keepAnswer} from './idempotency.js';
import {buildTraining, daySessions, withHeartRateLoad, withoutRunningGym, weekStart, eventPlan, proposalStrain} from './app-training.js';
import {buildCalendar,walkWindows} from './app-calendar.js';
import {buildYear,hasHistory,yearRange} from './app-year.js';
import {buildFound} from './setup-found.js';
import {activityTelemetryEnergy} from './activity-energy-check.js';
import { minuteRows } from './google-hourly.js';
import {buildMilestones} from './app-milestones.js';
import { buildShareWeek, mondayOf } from './share-week.js';
import { buildShareMilestones, intervalsRecord } from './share-milestone.js';
import {buildHealth} from './app-health.js';
import {buildHealthSeries,SERIES_METRICS,SERIES_RANGES} from './health-series.js';
import {seriesRows} from './health-series-store.js';
import {buildWeightSeries} from './weight-trend.js';
import {historyFacts,historyWanted} from './coach-history.js';
import {COMPARE_DAYS,asksSleepYearAgo,doneWorkoutCard,sleepYearCard,sleepYearFacts} from './coach-answer-cards.js';
import {translateMemories} from './memory-translate.js';
import {vo2maxView,aurinAgeView,estimatePoints,profileAge,withNorm,fitnessNormOf} from './health-estimates.js';
import {buildDays,DAYS_MAX} from './app-days.js';
import {buildFood, entryTime, mealOf} from './app-food.js';
import {topicHistory} from './today-topic.js';
import {buildFoodWeek,weekDay} from './app-food-week.js';
import {normalizeProfile,effectiveProfile,keptOtherSports,withBirthYear,withCurrentAge,sleepSettings} from './energy-profile.js';
import { planNote, weekKeepsTargets, mondayOf as skipMonday } from './deficit-guard.js';
import {withoutProDiet, cleanAvoid, avoidedIn, dietSummary} from './diet.js';
import {athleteFocus,withPlanRaces,racePhase,mainKindsOf,SPORT_KINDS,normalizeFocus,withGoalType,goalTypeOf} from './athlete-focus.js';
import { splitFacts, triathlonSplit } from './triathlon-split.js';
import { getTrainingProfile } from './training-profile.js';
import { loadProfiles, refreshSuggestions, pinUsualWake, loadEffectiveProfile } from './profile-suggestions.js';
import {syncWeights,storedWeights} from './weight-sync.js';
import {syncWellnessToIntervals} from './wellness-sync.js';
import {forwardWatchWorkouts, forwardToGoogle} from './watch-forward.js';
import {askCoach,coachContext,lightModel,assistantTask,engineSport,compactWellness,callOpenAI} from './coach-assistant.js';
import { consentStatus } from './consent.js';
import {assistantAppContext,selectedAssistantContext} from './assistant-app-context.js';
import { validateCoachActions, actionSafetyContext, actionsNote, coachPlanTemplates, requestedMuscles, chatV1On, actionSummary, planAroundCard, eventSport } from './coach-actions.js';
import { QUICK_CHIPS, quickSnapshot, quickOptions, quickChange, previewFollows, scaleGymRows, quickMemory, quickEntry } from './coach-quick-change.js';
import { buildReviewInput, reviewDay, dayReadiness, usageCost } from "./coach-review.js";
import { trendFacts } from "./trend-facts.js";
import { workloadMetrics, loadBalance, LOAD_HISTORY_DAYS } from "./workload-ratio.js";
import { planOverview } from "./plan-overview.js";
import { MANUAL_SPORTS, manualWorkoutType, isOtherSport, typeName } from "./activity-type.js";
import { illnessReturn, returnAnswer, RETURN_ANSWERS } from "./illness-return.js";
import { createReflection, listReflections, sessionNote, activityFromRow, dedupeActivities, fillWellness } from "./coach-reflection.js";
import { addLoads } from "./training-load.js";
import { savePersonalFood } from './personal-foods.js';
import { processFoodGoogle, backfillFoodGoogle } from './food-google-sync.js';
import { recentWorkoutRatings, workoutRatings, exercisePreferences } from "./exercise-feedback.js";
import { isFoodLogMessage, buildFoodDraft, foodDraftSummary } from "./food-chat.js";
import { loadRecoveryValidation } from "./recovery-validation.js";
import { handleGoogleOAuth } from "./google-oauth.js";
import { getStrengthHistory, parseStrengthPlan } from "./strength-history.js";
import { explainWorkout, athleteSteps, athleteMinutes, fuelPlan, systemOfIntensity } from "./workout-explanation.js";
import { libraryBricks } from "./brick-workouts.js";
import { aiWorkoutPick } from "./ai-workout-pick.js";
import { composeWorkout, editWorkout, dailyOwnWorkout, fewMatches, composeKey, libraryKind, COMPOSE_VARIANTS } from "./ai-workout-compose.js";
import { rankOptions, namedGym, lateOptions, pickEvening, markEvening, eveningPhase, saunaSigns, dayChoice, recentKinds, sportReturns, pickState, savePick, undoSkip, lessKinds, setLess, pickSignature, storedDetails, storeDetails, claimDetails, finishDetails, AI_RETRY_MS, AI_BUDGET_MS, workoutLines, gymLines } from "./coach-pick.js";
import { activityKindOf } from "./activity-match.js";
import { countCoachStart, warmPopularCoaches } from "./coach-warm.js";
import { getWorkout, searchWorkoutLibrary, parseWorkoutSearchFilters, getCapabilities, capabilitiesWithLevel, trainingLevels, levelRise, getScheduledWorkouts, recordWorkoutFeedback, scheduleWorkoutInIntervals, generateWorkout, scheduledLink, stepRows } from "./workout-library.js";
import { buildCyclingCoachV2 } from "./cycling-coach-v2.js";
import { athleteThresholds, rideFtpFor } from "./intervals-athlete.js";
import { grantedExtras } from "./google-scopes.js";
import { renderForEnvironment, MAX_MINUTES } from "./workout-model.js";
import { plannedEventWorkout } from "./planned-detail.js";
import { getWeekPlan, saveWeekPlan, sanitizeWeekPlan, testRoom, addWeekSport, addWeekEvent, resetWeekPlan, planWeekRoles, freeMinutes, roleTime, usualFor, rolesAfterRace, roleFor, ROLE_FOCUS, ROLE_LABELS, weekTargets, targetFor, weekLoadsBefore, hrvWeekTrendDown, hrvTrend, hrvSourceRows, weeklyRunCap, weeklyRideCap, capRideLength, noviceSports, hardLegSets, HARD_LEG_SETS, capRunVolume, committedRunMinutes, playedCheck } from "./week-planner.js";
import { availabilityOn, longestFree, ownLength, trainingBudget, parseTimeWindow, validDay as validTrainingDay } from './training-availability.js';
import { saveCalendarFree, clearCalendarFree, pruneCalendarFree } from './calendar-free.js';
import { getCheckin, readinessCheckin, bedtimeSigns, saveCheckin, feelingOf, journalSickReturn } from './morning-checkin.js';
import { HISTORY_DAYS, nutritionDayOf, nutritionDayOfToday, saveNutritionDay, withTodaysChange, loadFoodHistory, buildFoodHistory } from './nutrition-days.js';
import { getChecks, upcomingTest } from './threshold-check.js';
import { saveSportChoice, sportExclusion, suggestedSports } from './sport-choice.js';
import { trainingStatus } from './training-status.js';
import { getAthleteState, updateAthleteState, explicitPreference, assertTrainingAllowed, proactiveAdvice, memoryList, pastMemoryList, memoryCheck, memoryChanges, memorySaves, usedMemories, healthMemorySince, statusCheck, pausedSports } from './athlete-state.js';
import { recentNotes, earlierToday, chatSummary, coachNoteDays, queueDayNote, summarizeChatStart, forgetNote, usersWithNotesDue, runCoachNotes } from './coach-notes.js';
import { inPlanWeek, leftOf, leftAtStart, withLeft, gymPhaseFor, planRacesNear, planWorkoutsFit, easeNovice, FREE_PLANS, planWholeWeek, triRaceDay, openWaterMinutes, TRI_RACES, planSports, chosenSports, savePlanState, planChoice, planUndo, missedSession, planSessionsLeft, proposalView, phaseLabel, planWeek, planWorkoutId, planSessionFor, planChanges, planEase, levelShift, systemOf, planTemplates, templateSummary, planSummary, planStart, planDays, startPlan, stopPlan, getTemplate, planName, planEdit, planWeekDays, planPreview, planCompletion, finishedPlan, closePlanResult } from './training-plans.js';
import { capWeekTargets, holdWeek, withHeld, recentlyIll, RESTED_TSB, estimatedTargets, weekProposal, withoutPlannedFrom, withoutPlannedOn, replanAffects, environmentFor, openWaterDue, activityHistoryEstimate, indoorMinutes, sessionsOn, sportOf } from './adaptive-week.js';
import { chatLibraryQuery, askedSession } from './chat-ask.js';
import { keepBackLimits, proposeWeekAI, adjustByChip, adjustByText, guardSessionChange, coachEases, kindOfSystem, KINDS, FOCUS_OF, WEEK_SPORTS, MIN_MINUTES } from './week-ai.js';
import { isHardSession, isHardKind } from './session-intensity.js';
import { reviseWeek, rulesRevision, sanitizeChanges, levelStep, levelStepSummary, revisionSignature, readRevision, saveRevision, decideRevision, shownRevision, liveRevision } from './week-revision.js';
import { movePlannedEvent, deletePlannedEvent, isStrengthEvent } from "./planned-events.js";
import { easierDayCard, trainedOut } from './night-check.js';
import { readinessFor, primaryNights, noBedtime } from './readiness.js';
import { lockReadiness } from "./readiness-lock.js";
import { saveStrainTarget, strainTargets } from "./strain-targets.js";
import { loadFitnessInsights, exerciseMuscles } from "./fitness-insights.js";
import { loadMuscleFatigue, loadTrainingDoses, muscleFatigue } from "./muscle-fatigue.js";
import { hardSets } from "./hard-sets.js";
import { loadMuscleDetail } from "./muscle-detail.js";
import { withRecoveryTime, todayRecovery } from "./recovery-time.js";
import { saveDayDecision, readDayDecision, intensityCap } from "./day-decision.js";
import { readGymPlan, ensureGymPlans, saveGymPlan, writeStrengthPlanToDb, restoreGymPlan, cancelGymPlan } from "./gym-plan-store.js";
import { trimGymPlan } from "./gym-trim.js";
import { mobilityPreferences } from "./mobility-preferences.js";
import { todayRoutines } from "./sport-routines.js";
import { mobilityPlan } from "./stretching.js";
import { listRecovery, addRecovery, updateRecovery, recoveryRoutine, describeRecovery } from "./recovery-plan.js";
import { checkWeek, checkSummary, checkChips, checkSignature, strainOf, overloadOf, withLoadSigns, kindOfPlanned, readWeekCheck, saveWeekCheck, decideWeekCheck, shownWeekCheck } from './week-check.js';
import { buildWeekRecalc, recalcDecided, fitRecalcGymDays, readWeekRecalcState, saveWeekRecalcState, appendWeekRecalcApplied, settleWeekRecalcUndo } from './week-recalc.js';
import { undoRecalcBackups } from './week-recalc-undo.js';
import { generateStrengthPlan, plannedSessionFromRows, splitParts, weeklyGymDays } from './strength-generator.js';
import { gymPlanSets } from './gym-plan-sets.js';
import { normalizeExerciseName, parseRenamed } from './strength-normalization.js';
import { writeStrengthPlanToIntervals } from './intervals-strength.js';
import { screenText, SCREENS, markScreenTextsStale } from "./screen-texts.js";
import { nightDetail } from "./night-detail.js";
import { applyGymChange } from './coach-gym-adjustment.js';
import { dashboardSyncStatus,startDashboardSync } from './dashboard-sync.js';
import { assistantStreamResponse } from './assistant-stream.js';
import legacyHealthApi, { daysKeepingFood, googleToken, loggedKcalRead, matchActivities } from "./index.js";
import { handleGoogleLogin } from "./google-login.js";
import { handleNativeConnect } from "./native-connect.js";
import { reviewRefusal, isReviewAccount, isStagingSampleAccount } from "./app-review.js";
import { noteRequest, noteSetupDone, noteFirstStep, noteGoalSaved, forgetOldUsage } from "./usage-stats.js";
import { updateFitnessEstimate, fitnessEstimatesSince } from "./own-vo2max-store.js";
import { ensureReviewSample } from "./review-sample.js";
import { handleNativeAppleLogin, forgetUsedAppleTokens } from "./apple-login.js";
import { ensureAssistantChats, chatContext, appendChatTurnIds, openChatForAnswer, dropEmptyChat, listChats, searchChats, readChat, deleteChat, deleteAllChats, startChatWithCoach, ownedChat, saveAnswerFeedback } from "./assistant-chats.js";
import { COACH_REPLY_CATEGORY, PUSH_REPLY_CHARS, pushOpening, replyPush, failedReplyPush, foreignPushReply } from "./coach-push-reply.js";
import { intervalsAuthorization, INTERVALS_TOKEN_PREFIX } from "./intervals-auth.js";
import { isStaging, markStaging } from "./staging.js";
import { coachEvalPrincipal, handleCoachEval } from "./coach-eval.js";
import { checkedCoachAnswer, coachCheckOn } from "./coach-checker.js";
import { limitBody, publicBodyLimit, SIGNED_IN_BODY_LIMIT } from "./body-limit.js";
import { accountRateLimit } from "./account-rate-limit.js";
import { loadTestPrincipal, handleLoadTest } from "./load-test.js";
import { isPublicPath, resolvePrincipal, unauthorizedResponse, handleSignOut, endConnectSession, sessionSecret, foreignOriginChange, sessionMatchesUser, slidingSession } from "./dashboard-auth.js";
import { appleAppSiteAssociation } from "./apple-app-site-association.js";
import { handleWorkoutTemplatesApi, publicSharePage } from "./workout-templates.js";
import { wwwRedirect, languageRedirect } from "./app-origin.js";
import { internalHeaders } from "./internal-auth.js";
import { deleteAccount, finishAccountDeletions, revokeGoogle, inactiveAccounts } from "./account-data.js";
import { forgetExpiredAiLimits } from "./ai-limit-memory.js";
import { withPlainErrors } from "./error-text.js";
import { handleIntervalsOAuth, disconnectIntervalsApp } from "./intervals-oauth.js";
import { scheduleIntervalsCatchUp, runIntervalsCatchUp } from "./intervals-catchup.js";
import { handleIntervalsWebhook } from "./intervals-webhook.js";
import { handleAppStoreNotification, forgetEndedPurchases, forgetOldStoreEvents, proActive, subscriptionRow } from "./app-store.js";
import { intervalsChanged, intervalsReads } from "./intervals-reads.js";
import { intervalsFetch } from "./intervals-backoff.js";
import { handleUltrahumanOAuth, disconnectUltrahuman, syncUltrahuman } from "./ultrahuman.js";
import { handleWhoopOAuth, disconnectWhoop, syncWhoop } from "./whoop.js";
import { wahooDetail } from "./wahoo-detail.js";
import { handleWahooOAuth, handleWahooWebhook, disconnectWahoo, syncWahoo, retryWahooExports, wahooRideExpected, readWahooTokens } from "./wahoo.js";
import { sendActivity, retrySyncSends, readSyncPrefs, healthAllowed, stopForwarding, stopForwardingTo } from "./sync-destinations.js";
import { ensureTenancy, TenancyUpgradeInProgress, findUser, ownerUser, smokeUser, usersWithProviders, usersWithAccount, usersWithPushTokens, usersWithHealthConsent, openSignup } from "./tenancy.js";
import { userDataEnvironment, prefetchUserData, deletionDatabase, UserDataUnavailable } from './user-data-shards.js';
import { FoodCatalogUnavailable, foodCatalogRequestPaused } from './food-catalog-storage.js';
import { handlePasskeyLogin } from "./passkeys.js";
import { handleEmailLogin, reviewCode } from "./email-login.js";
import { handleWaitlistSignup, forgetOldWaitlist } from "./testflight-waitlist.js";
import { forgetStaleRequestLimits } from "./ip-rate-limit.js";
import { emailConfigured } from "./email-sender.js";
import { needsAIAccess, aiRouteFeature } from "./ai-routes.js";
import { clearConnectionHealth, connectionProblems, dataSources, withoutBrokenConnections } from "./connection-health.js";
import { handleSupportReport, handleReportView } from "./support-report.js";
import { handleUnsubscribe } from "./product-emails.js";
import { saveAppleHealth, appleHealthStatus, disconnectAppleHealth, connectAppleHealth, appleBodyTooLarge } from "./apple-health.js";
import { handlePushToken, sendMorningReadiness, hasLastNight, inMorningWindow, pushConfigured, listPushTokens, sendPush, deletePushToken, MORNING_READINESS, hidesValues, COACH_THREAD } from "./push.js";
import { stretchPush, STRETCH_CATEGORY } from "./stretch-push.js";
import { coachNudge, tiredCheck, TIRED_ANSWERS, swapOffer, easedCard, easedPush, hardSession, easierSwap, restDayOffer, REST_DAY, zoneShiftHours, COACH_PUSH, COACH_SWAP_CATEGORY, COACH_FROM_HOUR, COACH_TO_HOUR, EVENING_FROM_HOUR } from "./coach-push.js";
import { waterNudge } from "./water-goal.js";
import { overviewPage, privacyPage, termsPage, supportPage, healthDataPage, notFoundPage, robotsTxt, sitemapXml } from './site-pages.js';
import { cachedPage } from './page-cache.js';
import { lang, textLang, withLang, storedLanguage, rememberLanguage, withUnits, storedUnits, rememberUnits, units, L } from "./lang.js";
import { appUpdateRequired, appApiLevel } from "./app-version.js";
import { namesForApp } from "./exercise-names-for-app.js";
import { compactOldData } from "./heart-rate-compaction.js";
import { upkeepHourSummary } from "./hour-summary.js";
import { DEFAULT_TIME_ZONE, validTimeZone, withTimeZone, storedTimeZone, rememberTimeZone, localNow, localToday, localDate, localHour, timeZone, zoneOffsetMs, dayStartUtc } from "./user-time.js";
import { readDaysTogether } from "./day-reads.js";
import { shiftDate, googleHealthFor, weekHealthDate, dashboardProfile, mondayOfDate, dayStartSql, mapLimit, userWeekStart } from "./dashboard-shared.js";
import { recentCoachProposals, ensureCoachInboxTable } from "./coach-inbox.js";
import { reopenDraft, showProposal } from "./coach-reopen.js";
import { chatUndo, lastUndoInChat, chatConfirmation, confirmationOnly, openDraftsOfLastAnswer, confirmInChat, notConfirmedAgain, answerAsks } from "./coach-chat-confirm.js";
import { recentWorkoutFeedback, reconcileWorkoutLibraryCompletions, matchScheduledActivity, writeIntervalsRpe } from "./library-workouts.js";
import { planningHistory, triathlonHistory, planForWeek, planTrendCheck, syncedPlans, planSportDates, planSportMinutes, todayPlace, weekForecast, trainingGymPlans, gymSheetLogged, weightKg, gymPlanMinutes } from "./plan-context.js";
import { rideReviewsForCoach, rideDetailsFor, isRideType } from "./coach-ride-reviews.js";
import { gapCheckin, postGapCheckin, welcomeBack, welcomeAnswer, easierWeek, injuryTrial, trialQuestion } from "./coach-gap-checkin.js";
import { weekSummary, summaryWeek, summaryDue, postWeekSummary, weekPostAgain, SUMMARY_FROM_HOUR } from "./coach-week-summary.js";
import { saveWeekDraft, readLatestWeekDraft, readWeekDraft, appendSundayTurn, formatWeekDraftResponse, adjustWeekByChip, adjustWeekByTextRules, swapDates, claimWeekDraft, openWeekDays, clearDraftWeek, undoDraftWeek, weekDraftOf, attachWeekDraft, adjustWeekByDays, cantDaysText, saysCannot, draftWorkoutId, easierText } from "./coach-sunday-week.js";
import { proposalCardDue, proposalPossible, usualSessions, proposalText, plannedIds, addedSince, beforeSaving } from "./coach-week-proposal.js";
import { raceWeek, postRaceWeek, RACE_WEEK_DAYS, RACE_WEEK_SPORTS } from "./coach-race-week.js";
import { stepList, bodySteps, historyStep, reviewStep, todayStep, notesStep, writingStep, checkStep, refineStep, sourceLines, cardSteps, REPEATED_STEPS } from "./coach-steps.js";
import { planComplianceRoute } from "./plan-compliance-route.js";
import { activityCompareRoute } from "./activity-compare.js";
import { heatAdvice } from "./heat-advice.js";
import { ownFitness, watchOnlyFitness, fitnessDays } from "./own-fitness.js";
import { handleStrengthAutomation, handleAdminApi } from "./routes-admin.js";
import { ownerPageResponse, ownerDataResponse, accessAllowed, ownerAccess } from "./owner-overview.js";
import { handleAccountApi } from "./routes-account.js";
import { pausedRefusal, consentRefusal, finishHealthPauses } from "./health-pause.js";
import { firstImport } from "./first-imports.js";
import { connectedTo } from "./connect-return.js";
import { handleSyncApi } from "./routes-sync.js";
import { handleGymToolsApi, handleGymPlanApi, confirmableGym } from "./routes-gym.js";
import { saveWeek } from "./week-save.js";
import { handleTrainingEditsApi, handleThresholdApi } from "./routes-training.js";
import { missedWorkout, missedWorkoutView, missedDecisions, offerSwap } from "./missed-workout.js";
import { handleFoodApi, queueFoodGoogleSafely } from "./routes-food.js";
import { handleRecipesApi, recipesOn, recipeIndex, planningProfile, keepAvoid, recipeMarks, mealPlan, saveMealPlan } from "./recipes.js";
import { handleHouseholdApi, forgetExpiredInvites, publicHouseholdInvitePage, getUserHouseholdContext, saveHouseholdMealPlan, avoidOf, shareSavedDiet } from "./household.js";
import { planCooking, cleanCookDays, cleanCookMoves } from "./cook-plan.js";
import { foodWorkouts, workoutHistory } from "./food-workouts.js";
import { planMeals, cookPeriod } from "./meal-plan.js";
import { handleCycleApi } from "./routes-cycle.js";
import { handleJournalApi, journalForCoach } from "./routes-journal.js";
import { saunaRisks } from "./journal-store.js";
import { muscleModelResponse } from "./muscle-model.js";
import { morningMetrics } from "./journal-impact.js";
import { cycleForCoach, pillsForCoach } from "./cycle-model.js";
import { ownerOnlyRefusal } from "./owner-only-routes.js";
import { setActivityKcal } from "./activity-edits.js";
import { hideActivity, mergeActivities, setActivityTime, undoActivityChange, rememberChange, setPillByCoach } from "./activity-chat-edits.js";
import { FOOD_CARD_TYPES, applyFoodCard } from "./coach-food-cards.js";
import { applyActivityLog } from "./coach-manual-workout.js";
import { applyFeeling, applyEffort } from "./coach-day-cards.js";
import { applyWeight, applyJournal, journalItemsForCoach } from "./coach-body-cards.js";
import { applySleepWake, applyActivityType } from "./coach-sleep-type-cards.js";
import { setupContext, applyPlanStop, applyRaceMove, applyEquipmentAdd, applyNotifyOff, applyEnvironment } from "./coach-setup-cards.js";
import { settingsContext, withSettings, applyCycleStart, applyThreshold, applyWahooSend, applyAppSetting } from "./coach-settings-cards.js";
import { applyWeekSportRemove, applySportOn, offSports } from "./coach-week-sports.js";
import { loadThresholdSessions } from "./threshold-check-state.js";
import { performanceTrends, intervalsCurves, recentIntervals, swimBests } from "./performance-trends.js";
import { saveReadOff } from "./source-reading.js";
import { readSending } from "./source-sending.js";
// The largest request body the coach route reads (POST /app/api/assistant).
const ASSISTANT_REQUEST_CHARS=64000;
// One photo with a message: a JPEG the app has made smaller, as a data URL.
const ASSISTANT_IMAGE_CHARS=2500000;
const validCoachImage=image=>/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)&&image.length<=ASSISTANT_IMAGE_CHARS;
const numOrNull=v=>v!=null&&v!==''&&Number.isFinite(Number(v))?Number(v):null;
const isPro=env=>subscriptionStatus(env).then(s=>s.plan==='ai').catch(()=>false);


// Requests that read or preview only and so keep the cache.
// The screen data the app just loaded, per user and path, for 30 s: the
// coach's text asks right after and compares the same state instead of
// building it again (Today: some 120 database reads). Kept in this copy of the
// server and, for the other copies, in the data center's cache under the data
// version (api-cache.js). Any write by the user drops it.
const SCREEN_PATHS = new Set(["/app/api/today", "/app/api/training", "/app/api/food-today"]);
const recentScreens = new Map();
// Training's calendar: each walk's measured active energy, as Today counts it
// (index.js), one ranged read per walk on the active-energy rows of its window.
async function calendarWalkKcal(env, windows) {
  const out = new Map();
  if (!windows.length) return out;
  try {
    const sql = "SELECT start_time,end_time,value_numeric,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('google-wearables','apple-health') AND data_type='active-energy-burned' AND start_time>=? AND start_time<? AND (record_role IS NULL OR record_role!='duplicate') ORDER BY start_time";
    const shown = windows.slice(-60);
    const results = await env.DB.batch(shown.map(w => env.DB.prepare(sql).bind(env.USER_ID, new Date(Date.parse(w.start) - 70 * 60000).toISOString(), w.end)));
    shown.forEach((w, i) => { const measured = activityTelemetryEnergy(w, minuteRows(results[i]?.results || [])); if (measured) out.set(w.id, measured.kcal); });
  } catch (error) { console.error("Calendar walk energy read failed", error.message); }
  return out;
}

function rememberScreen(userId, path, json) {
  if (recentScreens.size > 500) recentScreens.clear();
  recentScreens.set(userId + "|" + path, { at: Date.now(), json });
}
const SCREEN_SECONDS = 30;
// Writes that keep the data version and still change what a screen shows (a sync).
const SCREEN_SYNCS = /^\/app\/api\/(health\/apple|sync\/activity)$/;
function recentScreen(userId, path) {
  const hit = recentScreens.get(userId + "|" + path);
  return hit && Date.now() - hit.at < SCREEN_SECONDS * 1000 ? hit.json : null;
}
function forgetScreens(userId) {
  for (const key of recentScreens.keys()) if (key.startsWith(userId + "|")) recentScreens.delete(key);
}
// Unlinking Apple (/app/api/me/apple), adding or removing passkeys and signing out everywhere change no training data.
const CACHE_NEUTRAL = /^\/app\/api\/(coach\/week-summary\/proposal$|sync\/(prefs|activity|retry)|food\/(label|photo|search|ai-lookup)|household\/(shopping-state|reminders-owner)$|recipes\/shopping$|workouts\/generate|gym\/generate|gym\/equipment\/detect|gym\/technique|training-profile\/estimate|assistant$|assistant\/stream|assistant\/chats|me\/apple$|health\/apple$|account\/(email\/(start|verify)|sign-out-everywhere)$|support\/report$|push\/token$|subscription\/transaction$|passkeys$|passkeys\/options$)/;
const STATIC_PATHS = new Set(['/logo.svg','/','/cs/','/privacy','/terms','/cs/privacy','/cs/terms','/support','/health-data','/robots.txt','/sitemap.xml']);

// An OAuth connection to Intervals.icu skips a scheduled job except at minute
// 40 (or the job's own minute) of every sixth hour (UTC).
function intervalsOAuthQuiet(env, minute = 40, now = new Date()) {
  if (!String(env.INTERVALS_API_KEY || "").startsWith(INTERVALS_TOKEN_PREFIX)) return false;
  return !(now.getUTCHours() % 6 === 0 && now.getUTCMinutes() === minute);
}
// Runs fn once per active user (with that user's env and credentials), for
// cron jobs and GitHub automations that act on everyone's data.
// `users`: only these (a webhook's, accountUsers) instead of everyone with the providers.
async function forEachUser(env, providers, fn, users = null) {
  const results = [];
  for (const user of users || await usersWithProviders(env.DB, env, providers)) {
    // The App Review demo account syncs with no third-party service (app-review.js).
    if (isReviewAccount(env, user)) continue;
    try {
      const scoped = await connectionEnvironment(await userDataEnvironment(env, user));
      // Texts written by a job (workouts sent to Intervals.icu, …) use the user's
      // app language, and its days the user's time zone.
      if (providers.some(p => (scoped.CONNECTED_PROVIDERS || []).includes(p))) {
        const [language, zone] = await Promise.all([storedLanguage(env.DB, user.id, { fresh: true }), storedTimeZone(env.DB, user.id, { fresh: true })]), unitsChoice = await storedUnits(env.DB, user.id);
        results.push({ userId: user.id, result: await withLang(language, () => withUnits(unitsChoice, () => withTimeZone(zone, () => fn(scoped, user)))) });
      }
    } catch (error) {
      console.error("Per-user job failed", user.id, error.message);
      results.push({ userId: user.id, error: error.message });
    }
  }
  return results;
}


// The users a webhook names by their account at the service, found by its
// index (connection_accounts). Going through every user and decrypting their
// keys made one webhook hit the 1000 database queries an invocation may make at
// around 200 users. A connection saved before that table is found by reading
// the keys without a row, once (backfillConnectionAccounts).
async function accountUsers(env, provider, externalId) {
  const users = await usersWithAccount(env.DB, env, provider, externalId);
  return users.length || !(await backfillConnectionAccounts(env, provider).catch(error => { console.error("Connection accounts backfill failed", error.message); return 0; })) ? users : usersWithAccount(env.DB, env, provider, externalId);
}
// The keys still decide: a row that no longer matches them does nothing.
async function forWahooUser(env, wahooUser, fn) {
  return forEachUser(env, ["wahoo"], async scoped => {
    if (String(readWahooTokens(scoped)?.user_id ?? "") !== wahooUser) return null;
    const result = await fn(scoped);
    if (result?.saved) { await matchActivities(scoped, { days: 3 }).catch(() => null); await bumpCacheVersion(scoped.DB); }
    return result;
  }, await accountUsers(env, "wahoo", wahooUser));
}
// Each athlete of a webhook in an invocation of their own (UserJobs), so a big
// batch never runs one invocation over its limits and loses the changes after
// the answer went out (deletions too). Without the binding (tests, local runs),
// or when the call did not go through, the work runs here.
async function intervalsWebhookFor(env, ctx, message) {
  const binding = env.USER_JOBS && typeof env.USER_JOBS.intervalsWebhook === "function" ? env.USER_JOBS : null;
  if (binding) {
    try {
      const result = await binding.intervalsWebhook(message);
      if (result?.ok === false) console.error("Intervals.icu webhook failed", message.athlete, result.error);
      return result;
    } catch (error) { console.error("Intervals.icu webhook invocation failed", message.athlete, error.message); }
  }
  return forIntervalsAthlete(env, ctx, message.athlete, message.parts, message.kinds, message.deleted);
}
// The UserJobs entrypoint's webhook call: one athlete's changes, in a fresh invocation.
export async function runIntervalsWebhookInvocation(env, ctx, { athlete, parts = [], kinds = [], deleted = [] } = {}) {
  try {
    await ensureTenancy(env.DB, env);
    await forIntervalsAthlete(env, ctx, String(athlete || ""), parts, kinds, deleted);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error?.message || String(error) };
  }
}
async function forIntervalsAthlete(env, ctx, athlete, parts, kinds, deleted = []) {
  return forEachUser(env, ["intervals"], async scoped => {
    if (!scoped.INTERVALS_ATHLETE_ID || scoped.INTERVALS_ATHLETE_ID !== athlete) return null;
    await intervalsChanged(scoped, kinds);
    const result = parts.length ? await legacyHealthApi.fetch(new Request("https://internal/sync/intervals/recent?parts=" + parts.join(",") + (deleted.length ? "&deleted=" + encodeURIComponent(deleted.join(",")) : ""), { method: "POST" }), scoped, ctx).then(r => r.json()).catch(error => ({ error: error.message })) : null;
    await bumpCacheVersion(scoped.DB);
    return result;
  }, await accountUsers(env, "intervals", athlete));
}


// The background jobs of one user, by the services they connected and the
// minute (UTC) they are due. One cron run used to go through every user in
// turn and hit the 1000 database queries a run may make (users with a higher
// account number then silently stopped syncing); now each user's due jobs run
// in an invocation of their own (UserJobs, user-jobs-entrypoint.js).
const minute = (cron, now, test) => cron === "* * * * *" && test(now.getUTCMinutes(), now.getUTCHours());
const every5 = (cron, now) => minute(cron, now, m => m % 5 === 0);
const USER_JOBS = [
  // Aurin's own VO2max and ages from the stored data at 4:47 and 16:47 UTC (a
  // minute no five-minute job shares), for everyone who consented, whatever they
  // connected; nothing is fetched from a service (own-vo2max-store.js). The run
  // after the user's noon works the day's row out again: the night and the
  // morning sync often arrive after the first run, which used to keep the day's
  // first value (in Europe 4:47 creates and 16:47 refreshes, in the Americas the other way round).
  { name: "fitness-estimate", providers: [], everyone: true, due: (cron, now) => minute(cron, now, (m, h) => (h === 4 || h === 16) && m === 47), run: async scoped => {
    // Calendar free minutes older than a week go on the morning run too (calendar-free.js, privacy policy).
    if (localHour() < 12) await pruneCalendarFree(scoped.DB, localToday()).catch(error => console.error("Calendar prune failed", error.message));
    return updateFitnessEstimate(scoped, { refresh: localHour() >= 12 });
  } },
  // After the user's midnight (0:00–6:00 in their zone), old Google data gets
  // thinner a step a minute: a workout's heart-rate samples older than a week become 5-minute
  // rows, those older than a month hourly rows, zone minutes hourly rows
  // (heart-rate-compaction.js). The hourly summary of steps and zones fills back a
  // day a minute and is checked once a night (hour-summary.js).
  { name: "sync", providers: ["google", "intervals"], due: () => true, run: async (scoped, ctx, controller) => {
    await app.scheduled(controller, scoped, ctx);
    if (controller.cron !== "* * * * *" || !(scoped.CONNECTED_PROVIDERS || []).includes("google")) return;
    await upkeepHourSummary(scoped.DB, scoped.USER_ID).catch(error => console.error("Hour summary upkeep failed", error.message));
    if (localHour() < 6) await compactOldData(scoped.DB, scoped.USER_ID).catch(error => console.error("Heart-rate compaction failed", error.message));
  } },
  // The morning readiness push once the night's data has synced (push.js), checked
  // every five minutes, at most once a local day. A job of its own: inside "sync" a
  // failing Google sync skipped it, and a user without Google or Intervals (Apple
  // Health, WHOOP, a ring) never had it checked.
  { name: "morning-push", providers: [], push: true, due: every5, run: (scoped, ctx) => morningPush(scoped, ctx) },
  // The coach's push, after the morning push above: for everyone with a phone to notify,
  // whatever they connected (push: chosen by push_tokens, not by a service; no sync runs
  // for them). At most one a local day (push_log).
  // Today's own plans the day coach eases, also in Wahoo and Intervals.icu (C1), before the coach's push tells it.
  { name: "coach-ease", providers: ["intervals", "wahoo"], due: every5, run: (scoped, ctx) => easeTodayPlans(scoped, ctx) },
  { name: "coach-push", providers: [], push: true, due: every5, run: (scoped, ctx) => coachPush(scoped, ctx) },
  // Water Build-up: one push at 14:00 and one at 18:00 when the day is behind (water-goal.js).
  { name: "water-push", providers: [], push: true, due: every5, run: (scoped, ctx) => waterPush(scoped, ctx) },
  // "Ready for a 6 min stretch?" after a synced ride, run or swim (stretch-push.js), once a day.
  { name: "stretch-push", providers: [], push: true, due: every5, run: (scoped, ctx) => stretchAfter(scoped, ctx) },
  // The coach's note of each day with chats and the tidy-up of its memory, after
  // the user's midnight (coach-notes.js): hourly, for the users with a day due.
  { name: "coach-notes", providers: [], notes: true, due: (cron, now) => minute(cron, now, m => m === 12), run: (scoped, ctx, controller) => runCoachNotes(scoped, { now: controller?.scheduledTime || Date.now() }) },
  { name: "google-food", providers: ["google"], due: every5, run: async scoped => { await backfillFoodGoogle(scoped.DB); await processFoodGoogle(scoped, { token: googleToken }); } },
  { name: "intervals-exports", providers: ["intervals"], due: every5, run: scoped => retryWorkoutExports(scoped) },
  // Done activities whose send to Google Health or Intervals.icu did not go through (sync-destinations.js).
  // Then Wahoo's workouts to Google Health (watch-forward.js), when switched on there.
  { name: "sync-sends", providers: ["google", "intervals"], due: every5, run: async scoped => {
    await retrySyncSends(scoped, { googleToken });
    await forwardToGoogle(scoped, { googleToken }).catch(error => console.error("Workout forward to Google failed", error.message));
  } },
  // Every hour at :20: the ring's last three days from Ultrahuman (the night lands in the morning).
  { name: "ultrahuman", providers: ["ultrahuman"], due: (cron, now) => minute(cron, now, m => m === 20), run: async scoped => { const r = await syncUltrahuman(scoped, { days: 3 }); if (r.saved) await bumpCacheVersion(scoped.DB); } },
  // Wahoo: plans not sent yet every five minutes; done workouts come by the webhook, and every
  // three hours a look in case one was missed (the Sandbox allows 250 requests a day for the app),
  // every hour on a day with a ride or run planned that Wahoo has not brought yet (wahooRideExpected).
  { name: "wahoo-exports", providers: ["wahoo"], due: every5, run: scoped => retryWahooExports(scoped) },
  { name: "wahoo", providers: ["wahoo"], due: (cron, now) => minute(cron, now, m => m === 35), run: async (scoped, ctx, controller) => {
    const now = controller?.scheduledTime || Date.now();
    if (new Date(now).getUTCHours() % 3 !== 0 && !(await wahooRideExpected(scoped, { now }))) return;
    const r = await syncWahoo(scoped, { days: 2, maxPages: 1 });
    if (r.saved) { await matchActivities(scoped, { days: 3 }).catch(() => null); await bumpCacheVersion(scoped.DB); }
  } },
  { name: "whoop", providers: ["whoop"], due: (cron, now) => minute(cron, now, m => m === 25), run: async scoped => { const r = await syncWhoop(scoped, { days: 3 }); if (r.saved) await bumpCacheVersion(scoped.DB); } },
  // Every 5 minutes for a personal API key; an OAuth connection gets
  // webhooks (/webhooks/intervals), so only a look every 6 hours in case
  // one was lost (an OAuth app has 100 requests per athlete a day).
  // After it, other apps' workouts no other source brought go to Intervals.icu
  // (watch-forward.js): with OAuth every half hour too, so a ride goes about
  // two hours after it ended; it asks Intervals.icu only when one is due.
  { name: "intervals-recent", providers: ["intervals"], due: every5, run: async (scoped, ctx, controller) => {
    const at = new Date(controller.scheduledTime || Date.now()), quiet = intervalsOAuthQuiet(scoped, 40, at);
    if (!quiet) await legacyHealthApi.fetch(new Request("https://internal/sync/intervals/recent", { method: "POST" }), scoped, ctx);
    if (!quiet || at.getUTCMinutes() % 30 === 10) await forwardWatchWorkouts(scoped).catch(error => console.error("Watch workout forward failed", error.message));
  } },
  // Done workouts and plans that missed Intervals.icu while it was disconnected
  // or refusing (intervals-catchup.js): every five minutes while one is pending
  // (a reconnect schedules it), hourly at :45 it also looks for sends refused
  // for good. Idle, one sync_status read.
  { name: "intervals-catchup", providers: ["intervals"], due: every5, run: (scoped, ctx, controller) => {
    const now = controller?.scheduledTime || Date.now();
    return runIntervalsCatchUp(scoped, { now, pendingOnly: new Date(now).getUTCMinutes() !== 45 });
  } },
  // Hourly at :50 until it is done: one more year of older Intervals.icu activities
  // (index.js syncIntervalsHistory), one request a run; then a single read of sync_status.
  { name: "intervals-history", providers: ["intervals"], due: (cron, now) => minute(cron, now, m => m === 50), run: async (scoped, ctx) => {
    const r = await legacyHealthApi.fetch(new Request("https://internal/sync/intervals/history", { method: "POST" }), scoped, ctx).then(r => r.json());
    if (r.activities_saved) await bumpCacheVersion(scoped.DB);
  } },
  // Hourly, half an hour after the Google Health sync: weight the same in the
  // app, Google Health and Intervals.icu, and Google wellness (sleep, steps,
  // heart rate, HRV, …) copied into Intervals.icu.
  { name: "intervals-wellness", providers: ["intervals"], due: (cron, now) => minute(cron, now, m => m === 30), run: async (scoped, ctx, controller) => {
    if (intervalsOAuthQuiet(scoped, 30, new Date(controller.scheduledTime || Date.now()))) return;
    await syncWeights(scoped, { googleToken }).catch(error => console.error("Weight sync failed", error.message));
    await syncWellnessToIntervals(scoped, { sleepSessions: (from, to) => legacyHealthApi.fetch(new Request(`https://internal/health/sleep?start=${from}&end=${shiftDate(to, 1)}`), scoped, ctx).then(r => r.json()).then(d => d.sessions || []) }).catch(error => console.error("Wellness sync failed", error.message));
  } }
];
export function dueUserJobs(cron, now) { return USER_JOBS.filter(job => job.due(cron, now)).map(job => job.name); }

// One user's due jobs, in the user's language, units and time zone; a failing
// job does not stop the next one.
export async function runUserJobs(env, ctx, { cron, scheduledTime }, user, names) {
  const scoped = await withoutBrokenConnections(await connectionEnvironment(await userDataEnvironment(env, user)), new Date(scheduledTime || Date.now()));
  const connected = scoped.CONNECTED_PROVIDERS || [];
  const jobs = USER_JOBS.filter(job => names.includes(job.name) && (job.push || job.notes || job.everyone || job.providers.some(p => connected.includes(p))));
  if (!jobs.length) return;
  const [language, zone] = await Promise.all([storedLanguage(env.DB, user.id, { fresh: true }), storedTimeZone(env.DB, user.id, { fresh: true })]), unitsChoice = await storedUnits(env.DB, user.id);
  const controller = { cron, scheduledTime };
  await withLang(language, () => withUnits(unitsChoice, () => withTimeZone(zone, async () => {
    for (const job of jobs) {
      try { await withOpsScope(env.DB, job.name, () => job.run(scoped, ctx, controller)); }
      catch (error) { console.error("Per-user job failed", user.id, job.name, error.message); }
    }
  })));
}
// The UserJobs entrypoint (user-jobs-entrypoint.js): a fresh invocation for one user.
// A failure of the user's own work (their data, their connections) comes back as
// { ok: false }, so a rejected call means the call itself did not go through.
export async function runUserJobsInvocation(env, ctx, { user, names, cron, scheduledTime }) {
  try {
    await ensureTenancy(env.DB, env);
    await runUserJobs(env, ctx, { cron, scheduledTime }, user, names);
    return { ok: true };
  } catch (error) {
    const message = error?.message || String(error);
    console.error("User jobs failed", user?.id, message);
    return { ok: false, error: message };
  }
}
// Up to USER_JOBS_AT_ONCE users at a time through the USER_JOBS binding, a new one as
// soon as any finishes (not batch after batch, where every batch waits for its slowest).
// 2026-11-25, ready for a wave: at 1,000 users with a phone to notify, 10 in lockstep
// batches every 5 minutes would take minutes per cron run. The staging probe sent 40
// calls from one request and 3 x 30 nested without a refusal (load-test.yml probe).
// Without the binding (tests, local runs), or when no call of the first ones went
// through, the jobs run here.
export const USER_JOBS_AT_ONCE = 25;
export async function fanOutUserJobs(env, ctx, controller, { concurrency = USER_JOBS_AT_ONCE } = {}) {
  const scheduledTime = controller.scheduledTime || Date.now();
  const names = dueUserJobs(controller.cron, new Date(scheduledTime));
  if (!names.length) return { users: 0, names };
  const due = USER_JOBS.filter(job => names.includes(job.name)), providers = [...new Set(due.flatMap(job => job.providers))];
  // A push job also goes to users with a phone to notify and no service its other jobs need.
  const notified = due.some(job => job.push) && pushConfigured(env) ? await usersWithPushTokens(env.DB, env) : [];
  // The coach's night note goes to the users who chatted, whatever they connected.
  const chatted = due.some(job => job.notes) ? await usersWithNotesDue(env.DB, env, scheduledTime) : [];
  // A job for everyone (once a day) goes to every consenting user.
  const everyone = due.some(job => job.everyone) ? await usersWithHealthConsent(env.DB, env) : [];
  const byId = new Map([...(await usersWithProviders(env.DB, env, providers)), ...notified, ...chatted, ...everyone].map(user => [user.id, user]));
  // The App Review demo account syncs with no third-party service (app-review.js).
  const users = [...byId.values()].filter(user => !isReviewAccount(env, user));
  const binding = env.USER_JOBS && typeof env.USER_JOBS.run === "function" ? env.USER_JOBS : null;
  const inline = async list => {
    for (const user of list) await runUserJobs(env, ctx, { cron: controller.cron, scheduledTime }, user, names).catch(error => console.error("Per-user job failed", user.id, error.message));
  };
  if (!binding) { await inline(users); return { users: users.length, names }; }
  // A rejected call is a broken binding, or that one user's invocation went over
  // a limit (CPU, queries). Running that user here would put the same load on
  // this cron run, which every user shares, so the user waits for the next run.
  const send = async user => {
    try {
      const result = await binding.run({ user, names, cron: controller.cron, scheduledTime });
      if (result?.ok === false) console.error("User jobs failed", user.id, result.error);
      return true;
    } catch (error) { console.error("User jobs invocation failed", user.id, error.message); return false; }
  };
  // Only when the first `concurrency` calls are all rejected is the binding taken as broken:
  // no new call starts, and every user whose call did not go through runs here.
  const through = new Set(), first = Math.min(concurrency, users.length);
  let next = 0, tried = 0, broken = false, verdict;
  const judged = new Promise(resolve => { verdict = resolve; });
  const worker = async () => {
    while (next < users.length && !broken) {
      // Past the first calls, a new one waits until one of them went through.
      if (next >= first && !through.size) { await judged; if (broken || next >= users.length) break; }
      const user = users[next++];
      if (await send(user)) { through.add(user.id); verdict(); }
      if (++tried === first && !through.size) { broken = true; verdict(); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, users.length) }, worker));
  if (broken) await inline(users.filter(user => !through.has(user.id)));
  return { users: users.length, names };
}

const worker = {
  async scheduled(controller, env, ctx) {
    await ensureTenancy(env.DB, env);
    // Data of deleted accounts that the delete request had no time for.
    // The rest of paused health data, and the last pass after a pause (health-pause.js).
    if (controller.cron === "* * * * *") await finishHealthPauses(env.DB, env.USER_DATA_ROUTING === 'true' || env.FOOD_CATALOG_ROUTING === 'true' ? { databaseForUser: id => deletionDatabase(env, id) } : {}).catch(error => console.error("Health data deletion failed", error.message));
    if (controller.cron === "* * * * *") await finishAccountDeletions(env.DB, env.USER_DATA_ROUTING === 'true' || env.FOOD_CATALOG_ROUTING === 'true' ? { databaseForUser: id => deletionDatabase(env, id) } : {}).catch(error => console.error("Account deletion failed", error.message));
    // Accounts unused for two years go with their data (privacy policy). Tried
    // every ten minutes between 2:00 and 3:00 UTC, as a cron minute can be missed.
    if (controller.cron === "* * * * *" && new Date().getUTCHours() === 2 && new Date().getUTCMinutes() % 10 === 0) {
      for (const user of await inactiveAccounts(env.DB, env).catch(error => { console.error("Inactive accounts read failed", error.message); return []; })) {
        await deleteAccount(await connectionEnvironment(await userDataEnvironment(env, user)), user, { budgetMs: 1000 }).catch(error => console.error("Inactive account deletion failed", user.id, error.message));
      }
    }
    // Remembered AI limits of deleted accounts whose week and month are over (ai-limit-memory.js).
    if (controller.cron === "* * * * *" && new Date().getUTCHours() === 2 && new Date().getUTCMinutes() % 10 === 5) await forgetExpiredAiLimits(env.DB).catch(error => console.error("AI limit memory cleanup failed", error.message));
    // Ended purchases of deleted accounts whose old records have run out (app-store.js, privacy policy).
    if (controller.cron === "* * * * *" && new Date().getUTCHours() === 2 && new Date().getUTCMinutes() % 10 === 5) await forgetEndedPurchases(env.DB).catch(error => console.error("Ended purchase cleanup failed", error.message));
    // The history of Apple's notifications older than two years (app-store.js, privacy policy).
    if (controller.cron === "* * * * *" && new Date().getUTCHours() === 2 && new Date().getUTCMinutes() % 10 === 5) await forgetOldStoreEvents(env.DB).catch(error => console.error("Store event cleanup failed", error.message));
    // Waitlist addresses a year after they joined, and all of them once Aurin is out (testflight-waitlist.js, privacy policy).
    // Usage counts and returns older than the privacy policy says (usage-stats.js).
    if (controller.cron === "* * * * *" && new Date().getUTCHours() === 2 && new Date().getUTCMinutes() % 10 === 8) await forgetOldUsage(env.DB).catch(error => console.error("Usage statistics cleanup failed", error.message));
    if (controller.cron === "* * * * *" && new Date().getUTCHours() === 2 && new Date().getUTCMinutes() % 10 === 7) await forgetOldWaitlist(env.DB, { released: paywallOn(env) }).catch(error => console.error("Waitlist cleanup failed", error.message));
    // Request limits nobody has used for two days (ip-rate-limit.js).
    if (controller.cron === "* * * * *" && new Date().getUTCHours() === 2 && new Date().getUTCMinutes() % 10 === 3) await forgetStaleRequestLimits(env.DB).catch(error => console.error("Request limit cleanup failed", error.message));
    // Invites to a shared meal plan past their week (household.js, privacy policy).
    if (controller.cron === "* * * * *" && new Date().getUTCHours() === 2 && new Date().getUTCMinutes() % 10 === 3) await forgetExpiredInvites(env.DB).catch(error => console.error("Household invite cleanup failed", error.message));
    // Apple sign-in tokens past their expiry: they cannot sign in anyway (apple-login.js).
    if (controller.cron === "* * * * *" && new Date().getUTCHours() === 2 && new Date().getUTCMinutes() % 10 === 3) await forgetUsedAppleTokens(env.DB).catch(error => console.error("Apple token cleanup failed", error.message));
    // Yesterday's failed syncs, broken connections and server errors, to the owner (ops-report.js);
    // only from the live server.
    if (!isStaging(env) && (controller.cron === "* * * * *" && new Date().getUTCHours() === 6 && new Date().getUTCMinutes() % 10 === 0)) await sendDailyOpsReport(env).catch(error => console.error("Daily ops report failed", error.message));
    // The coach's instructions of the sports that chat a lot stay in OpenAI's cache (coach-warm.js); only the live server.
    if (!isStaging(env) && controller.cron === "* * * * *") ctx.waitUntil(warmPopularCoaches(env, { now: new Date(controller.scheduledTime || Date.now()) }).catch(error => console.error("Coach cache job failed", error.message)));
    // Every user's jobs due this minute (USER_JOBS), each user in its own invocation.
    await fanOutUserJobs(env, ctx, controller);
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const www = wwwRedirect(url, request.method);
    if (www) return www;
    const moved = languageRedirect(url, request.method);
    if (moved) return moved;
    // Static pages stay independent of storage availability.
    // Crawlers and link checkers ask with HEAD too; a 401 there keeps the site out of search.
    if (STATIC_PATHS.has(url.pathname) && (request.method === 'GET' || request.method === 'HEAD')) {
      const page = await cachedPage(url, env, ctx, () => staticRoute(url, request, env));
      return request.method === 'HEAD' ? new Response(null, page) : page;
    }
    try { await ensureTenancy(env.DB, env, { request }); }
    catch (error) {
      if (error instanceof TenancyUpgradeInProgress) return Response.json({status:"error",message:error.message},{status:503,headers:{"Retry-After":"30","Cache-Control":"no-store"}});
      throw error;
    }
    const rawEnv = env;
    // Deny by default: only allowlisted routes are reachable without a session or API key.
    let principal = await resolvePrincipal(request, env);
    // The coach evaluation workflow acts as the owner, on the test server only.
    if (!principal && url.pathname === "/automation/coach-eval") principal = await coachEvalPrincipal(request, env);
    if (!principal && url.pathname === "/automation/load-test") principal = await loadTestPrincipal(request, env);
    const isPublic = isPublicPath(url.pathname);
    // Nobody signed in: the body is read only up to a limit (body-limit.js, SEC-013).
    let publicLimited = false;
    if (isPublic && !principal) {
      const limited = await limitBody(request, publicBodyLimit(url.pathname));
      if (limited.response) return limited.response;
      request = limited.request;
      publicLimited = true;
    }
    // A problem report's screenshot and diagnostics behind the signed link in its e-mail (support-report.js).
    if (url.pathname.startsWith("/support/report/")) return handleReportView(request, rawEnv, url, { reportDb: async id => { const account = await findUser(rawEnv.DB, id, rawEnv); return account ? (await userDataEnvironment(rawEnv, account)).DB : null; } });
    // Unsubscribing from product news by the signed link in each such e-mail (product-emails.js).
    if (url.pathname.startsWith("/email/unsubscribe/")) return handleUnsubscribe(request, rawEnv, url, { userExists: async id => Boolean(await findUser(rawEnv.DB, id, rawEnv)) });
    // The owner's overview from any browser (Petr 2026-11-28): Cloudflare Access's one-time code to
    // the owner's e-mail and its signed token for OWNER_EMAIL are the sign-in, no session or passkey.
    // Without Access set up (the test server, locally) the owner's session decides below.
    if (url.pathname === "/app/owner/data" && request.method === "GET" && await ownerAccess(request, rawEnv)) return ownerDataResponse(rawEnv);
    if (!isPublic && !principal) {
      // A browser opening an address that isn't a page (a mistyped or old link) gets the site's 404 page.
      if ((request.method === 'GET' || request.method === 'HEAD') && /text\/html/.test(request.headers.get('Accept') || '')) {
        const page = notFoundPage(request);
        return request.method === 'HEAD' ? new Response(null, page) : page;
      }
      return unauthorizedResponse(request);
    }
    let user = null, prefetched = null;
    if (principal?.kind === "user") {
      // The route and the catalogue state alongside the user row (user-data-shards.js).
      prefetched = prefetchUserData(rawEnv, principal.userId);
      user = await findUser(env.DB, principal.userId, env);
      // A cookie from before the user signed out everywhere (or changed the e-mail, removed a passkey or the Apple ID) is no cookie.
      if (user && !sessionMatchesUser(principal, user)) { user = null; principal = null; }
      if (!user && !isPublic) return unauthorizedResponse(request);
      // A stale or orphaned cookie on a public route is nobody signed in: the same body limit (SEC-013).
      if (!user && !publicLimited) {
        const limited = await limitBody(request, publicBodyLimit(url.pathname));
        if (limited.response) return limited.response;
        request = limited.request;
        publicLimited = true;
      }
    } else if (principal?.kind === "system") {
      // The deploy smoke test acts as its own empty account, never as the owner (tenancy.js smokeUser).
      user = await smokeUser(env.DB, env);
      if (!user) return Response.json({status:'error',message:'The deploy check account is not set up (SMOKE_USER_EMAIL).'},{status:503,headers:{'Cache-Control':'no-store'}});
    } else if (principal?.kind === "owner" || principal?.kind === "coach-eval") {
      // The owner's coach evaluation (coach-eval.js) reads the owner's own data.
      user = await ownerUser(env.DB, env);
    }
    if (user) {
      // A GET only reads: repeated identical reads within it are asked once (tenancy.js memoizableSql).
      try { env = await connectionEnvironment(await userDataEnvironment(rawEnv, user, prefetched && user.id === Number(principal.userId) ? prefetched : null, { memo: request.method === "GET" })); }
      catch (error) {
        if (error instanceof UserDataUnavailable || error instanceof FoodCatalogUnavailable) return Response.json({status:'storage_unavailable',message:error instanceof FoodCatalogUnavailable?error.message:withLang(request.headers.get('X-Interface-Language')||/(?:^|;\s*)lw-lang=(cs|en)/.exec(request.headers.get('cookie')||'')?.[1],()=>L('Tvoje data jsou teď nedostupná. Zkus to za chvíli.', 'Your data is unavailable right now. Try again in a moment.'))},{status:503,headers:{'Retry-After':'30','Cache-Control':'no-store'}});
        throw error;
      }
    }
    else env = { ...rawEnv, DB: null, RAW_DB: rawEnv.DB };
    // Everything written for the user in this request follows the app language:
    // the app sends it with each request; otherwise the remembered choice.
    const headerLang = request.headers.get('X-Interface-Language');
    const cookieLang = /(?:^|;\s*)lw-lang=(cs|en)/.exec(request.headers.get('cookie') || '')?.[1];
    if (user && headerLang) await rememberLanguage(rawEnv.DB, user.id, headerLang);
    const language = headerLang || cookieLang || (user ? await storedLanguage(rawEnv.DB, user.id) : 'cs');
    // Units the same way (X-Units: metric|imperial), remembered so cron jobs and e-mails use them.
    const headerUnits = /^(metric|imperial)$/i.test(String(request.headers.get('X-Units') || '').trim()) ? request.headers.get('X-Units').trim().toLowerCase() : null;
    if (user && headerUnits) await rememberUnits(rawEnv.DB, user.id, headerUnits, language);
    const unitsChoice = headerUnits || (user ? await storedUnits(rawEnv.DB, user.id) : 'metric');
    // Days follow the user's time zone: the browser's, sent with app requests; otherwise the remembered one.
    const headerZone = validTimeZone(request.headers.get('X-Time-Zone'));
    if (user && headerZone) await rememberTimeZone(rawEnv.DB, user.id, headerZone);
    const zone = headerZone || (user ? await storedTimeZone(rawEnv.DB, user.id) : DEFAULT_TIME_ZONE);
    // What Food → Week adds to the days' calorie targets (food-week-change.js).
    return withWeekChanges(request.headers.get('X-Food-Week'), () => withLang(language, () => withUnits(unitsChoice, () => withTimeZone(zone, () => routeRequest(request, env, ctx, { url, rawEnv, principal, user, isPublic })))));
  }
};

async function routeRequest(request, env, ctx, { url, rawEnv, principal, user, isPublic }) {
    {
    // Every change made with the session cookie, whatever the route.
    if (foreignOriginChange(request, principal)) return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    const signedIn = principal?.kind === "user" && Boolean(user);
    if (signedIn) {
      // Requests per account (account-rate-limit.js) and the size of what it sends (body-limit.js).
      const limited = await accountRateLimit(request, rawEnv, user.id);
      if (limited) return limited;
      const sized = await limitBody(request, SIGNED_IN_BODY_LIMIT);
      if (sized.response) return sized.response;
      request = sized.request;
    }
    // Routes only the old web dashboard used: the owner's (owner-only-routes.js).
    const ownerOnly = ownerOnlyRefusal(url.pathname, { signedIn, user });
    if (ownerOnly) return ownerOnly;
    // Health data paused (health-pause.js): only the account, consent, Pro and settings answer.
    if (signedIn && user.healthPaused && !user.isOwner) { const paused = pausedRefusal(request.method, url.pathname); if (paused) return paused; }
    // No consent to health data yet: no health data comes in (health-pause.js consentRefusal).
    if (signedIn && user.healthConsent === false && !user.healthPaused && !user.isOwner) { const refused = consentRefusal(request.method, url.pathname); if (refused) return refused; }
    // Usage statistics from requests the app sends anyway (usage-stats.js), once the app told the account; off with "Share usage data".
    if (signedIn && !user.healthPaused && user.healthConsent !== false) {
      const who = { ...user, isReview: isReviewAccount(rawEnv, user) };
      noteRequest(rawEnv.DB, ctx, who, request.method, url.pathname);
      // A new account's finished setup and first step: their routes call these once saved.
      env = { ...env, USAGE: { setupDone: () => noteSetupDone(rawEnv.DB, ctx, who), firstStep: () => noteFirstStep(rawEnv.DB, ctx, who), goalSaved: () => noteGoalSaved(rawEnv.DB, env.DB, ctx, who) } };
    }
    if(signedIn&&needsAIAccess(request.method,url.pathname)){
      try{await assertAIAccess(env,aiRouteFeature(url.pathname));}catch(error){return error.consent?Response.json({status:'ai_consent_required',message:error.message},{status:403}):Response.json({status:'subscription_required',message:error.message},{status:402});}
    }


    // Legacy Google Health endpoints live in index.js. The deployed Worker
    // uses entrypoint.js, so expose these routes explicitly instead of letting
    // them fall through to the dashboard gateway.
    if (url.pathname === "/sync/google" || url.pathname === "/sync/google/status" || url.pathname === "/health/sleep") {
      return legacyHealthApi.fetch(request, env, ctx);
    }
    if (url.pathname === "/automation/strength") return handleStrengthAutomation(request, env, ctx);
    if (url.pathname === "/automation/coach-eval") return handleCoachEval(request, env, principal);
    // No user here, so env.DB is null: the route works on the server's own databases (rawEnv).
    if (url.pathname === "/automation/load-test") return handleLoadTest(request, rawEnv, principal);
    // Wahoo's webhook: a finished workout of whoever is connected to that Wahoo account.
    if (url.pathname === "/webhooks/wahoo" && request.method === "POST") return handleWahooWebhook(request, rawEnv, (wahooUser, fn) => forWahooUser(rawEnv, wahooUser, fn));
    // Intervals.icu's webhooks: what changed for an athlete connected with OAuth.
    if (url.pathname === "/webhooks/intervals" && request.method === "POST") return handleIntervalsWebhook(request, rawEnv, ctx, (athlete, parts, kinds, deleted) => intervalsWebhookFor(rawEnv, ctx, { athlete, parts, kinds, deleted }));
    // App Store Server Notifications V2: renewals, expiry, refunds and revocation of Aurin Pro (app-store.js).
    if (url.pathname === "/webhooks/app-store" && request.method === "POST") return handleAppStoreNotification(request, rawEnv);
    // Passkeys in the iPhone app: the app's associated domain (apple-app-site-association.js).
    const siteAssociation = appleAppSiteAssociation(request, rawEnv, url.pathname);
    if (siteAssociation) return siteAssociation;
    // A workout shared with a link: its page and preview image, for anyone.
    const sharePage = await publicSharePage(request, rawEnv.DB, url, rawEnv);
    if (sharePage) return sharePage;
    // An invite to a linked household: its page, for anyone with the link.
    const householdPage = await publicHouseholdInvitePage(request, rawEnv.DB, url, rawEnv);
    if (householdPage) return householdPage;
    // The App Review demo account connects no third-party service and sends nothing out (app-review.js).
    const demoRefusal = reviewRefusal(rawEnv, user, request.method, url.pathname);
    if (demoRefusal) return demoRefusal;
    // Only if Apple asks for it when the Services ID is set up: the file's content as a secret.
    if ((url.pathname.startsWith('/oauth/google') || url.pathname.startsWith('/oauth/intervals') || url.pathname.startsWith('/oauth/ultrahuman') || url.pathname.startsWith('/oauth/whoop') || url.pathname.startsWith('/oauth/wahoo')) && !signedIn) return new Response(L('Připojení se nepodařilo ověřit. Zavři okno a zkus to v aplikaci znovu.', 'Couldn\'t verify the connection. Close this window and try again in the app.'),{status:401});
    const googleOAuth = await handleGoogleOAuth(request, env, url.pathname);
    if (googleOAuth) {if(url.pathname==="/oauth/google/callback"&&connectedTo(googleOAuth,"google")){await clearConnectionHealth(env,'google');await dashboardSyncStatus(env.DB);await env.DB.prepare("DELETE FROM sync_status WHERE user_id=? AND sync_name='initial_google'").bind(env.USER_ID).run();await initialImport(await connectionEnvironment(env),ctx);}return endConnectSession(googleOAuth);}
    const intervalsOAuth = await handleIntervalsOAuth(request, env, url.pathname);
    // A new Intervals.icu connection imports its history, the same as a pasted key.
    if (intervalsOAuth) {if(url.pathname==="/oauth/intervals/callback"&&connectedTo(intervalsOAuth,"intervals")){await clearConnectionHealth(env,'intervals');await dashboardSyncStatus(env.DB);await env.DB.prepare("DELETE FROM sync_status WHERE user_id=? AND sync_name IN ('initial_intervals','intervals_history')").bind(env.USER_ID).run();await scheduleIntervalsCatchUp(env).catch(error=>console.error('Intervals.icu catch-up schedule failed',error.message));await initialImport(await connectionEnvironment(env),ctx);}return endConnectSession(intervalsOAuth);}
    // A new Ultrahuman connection imports the ring's last two months (readiness's baseline).
    const ultrahumanOAuth = await handleUltrahumanOAuth(request, env, url.pathname);
    if (ultrahumanOAuth) {if(url.pathname==="/oauth/ultrahuman/callback"&&connectedTo(ultrahumanOAuth,"ultrahuman"))firstImport(env,ctx,"ultrahuman");return endConnectSession(ultrahumanOAuth);}
    const whoopOAuth = await handleWhoopOAuth(request, env, url.pathname);
    if (whoopOAuth) {if(url.pathname==="/oauth/whoop/callback"&&connectedTo(whoopOAuth,"whoop"))firstImport(env,ctx,"whoop");return endConnectSession(whoopOAuth);}
    // A new Wahoo connection brings its done workouts and sends the plans ahead.
    const wahooOAuth = await handleWahooOAuth(request, env, url.pathname);
    if (wahooOAuth) {if(url.pathname==="/oauth/wahoo/callback"&&connectedTo(wahooOAuth,"wahoo"))firstImport(env,ctx,"wahoo");return endConnectSession(wahooOAuth);}
    // Signing out ends every session of the account on the server too (dashboard-auth.js).
    if (url.pathname === "/app/logout" && request.method === "POST") return handleSignOut(request, rawEnv, signedIn ? user : null);
    const nativeConnect = await handleNativeConnect(request, rawEnv, url, { user, signedIn });
    if (nativeConnect) return nativeConnect;
    // Sign in with Apple inside the iPhone app; the token that revokes it is kept with the user's keys.
    const nativeApple = await handleNativeAppleLogin(request, rawEnv, url.pathname, { saveRefreshToken: async (account, token) => saveConnectionSecret(await userDataEnvironment(rawEnv, account), "apple", token) });
    if (nativeApple) return nativeApple;
    const googleLogin = await handleGoogleLogin(request, rawEnv, url.pathname);
    if (googleLogin) return googleLogin;
    const passkeyLogin = await handlePasskeyLogin(request, rawEnv, url.pathname);
    if (passkeyLogin) return passkeyLogin;
    const waitlist = await handleWaitlistSignup(request, rawEnv, url.pathname);
    if (waitlist) return waitlist;
    const emailLogin = await handleEmailLogin(request, rawEnv, url.pathname, ctx);
    if (emailLogin) return emailLogin;
    // The owner's overview of accounts and subscriptions (owner-overview.js): the page holds no
    // data and offers the passkey sign-in; its data only for the owner, anyone else gets 404.
    if (url.pathname === "/app/owner" && request.method === "GET") return signedIn && !user.isOwner ? notFoundPage(request) : ownerPageResponse();
    if (url.pathname === "/app/owner/data" && request.method === "GET") return signedIn && user.isOwner && await accessAllowed(request, rawEnv) ? ownerDataResponse(rawEnv) : Response.json({ status: "error", message: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
    if (url.pathname.startsWith("/app/api/")) {
      if (!user) return unauthorizedResponse();
      // The App Review account shows a sample athlete's Apple Health (review-sample.js);
      // only while its fixed code works; two rows read an hour, no query at all for anyone
      // else. Paused health data stays paused.
      // A sample…@test.aurin.health account on the test server gets the same sample; sample+tired@ one with a rough last week.
      if (((isReviewAccount(rawEnv, user) && reviewCode(rawEnv, String(user.email || "").trim().toLowerCase())) || isStagingSampleAccount(rawEnv, user)) && !user.healthPaused) await ensureReviewSample(env, { later: job => ctx.waitUntil(job), tired: isStagingSampleAccount(rawEnv, user) && /\+tired@/i.test(String(user.email || "")) }).catch(error => console.error("Review sample failed", error.message));
      if (foodCatalogRequestPaused(request, env, url.pathname)) return Response.json({status:'catalog_upgrade',message:new FoodCatalogUnavailable().message},{status:503,headers:{'Retry-After':'30','Cache-Control':'no-store'}});
      // A write the app replays after a lost signal is stored once (idempotency.js).
      const response = await withIdempotency(request, env, url, r => handleDashboardApi(r, env, ctx, url, { user, signedIn }));
      // A write that saved nothing new (the same free time from the calendar) changes nothing below.
      const unchanged = response.headers.get(UNCHANGED_HEADER) === "1";
      if (unchanged) response.headers.delete(UNCHANGED_HEADER);
      // Any change by the user lets the coach's texts answer it at once (screen-texts.js).
      const planChange = request.method !== "GET" && !CACHE_NEUTRAL.test(url.pathname) && !unchanged;
      if (request.method !== "GET" && !unchanged) forgetScreens(user.id);
      // A sync that keeps the data version drops the screens kept for other copies of the server too.
      if (request.method !== "GET" && !unchanged && SCREEN_SYNCS.test(url.pathname)) ctx?.waitUntil?.(Promise.all([...SCREEN_PATHS].map(path => forgetCached(env, "screen:" + path))).catch(() => {}));
      // A change by the user makes the cached coach inputs outdated; a meal or a drink only what shows food (api-cache.js).
      if (planChange) await bumpCacheVersion(env.DB, { food: FOOD_WRITE.test(url.pathname) });
      // A changed plan makes the coach's text of the day outdated (screen-texts.js).
      if (planChange && response.ok) await markScreenTextsStale(env).catch(() => {});
      // Today's screen data, kept a moment for the coach's text that follows it.
      if (request.method === "GET" && response.ok && SCREEN_PATHS.has(url.pathname) && !url.searchParams.get("date")) {
        // Also in the data center's cache: the coach's text often runs in another copy of the server.
        ctx?.waitUntil?.(response.clone().json().then(json => { rememberScreen(user.id, url.pathname, json); return keepCached(env, "screen:" + url.pathname, json, SCREEN_SECONDS); }).catch(() => {}));
      }
      // A session in use gets a fresh 30-day cookie once a day (dashboard-auth.js).
      return slidingSession(request, response, sessionSecret(rawEnv));
    }
    if (!user) return unauthorizedResponse();
    return app.fetch(request, env, ctx);
    }
}

// The central database with reads started side by side sent in one trip
// (d1-batch.js): signing in reads the user, the route and the catalogue state at once.
const batchedEnv = env => (env?.DB ? { ...env, DB: batchingD1(env.DB) } : env);

export default {
  scheduled: worker.scheduled,
  async fetch(request, env, ctx) {
    // An installed iPhone app older than the API answers with 426 (app-version.js).
    const outdated = appUpdateRequired(request);
    if (outdated) return isStaging(env) ? markStaging(outdated) : outdated;
    // Server errors are counted for the owner's morning e-mail (ops-report.js); 503 is a planned "try again".
    const route = `${request.method} ${routeName(new URL(request.url).pathname)}`;
    const count = message => ctx?.waitUntil?.(countOpsEvent(env.DB, "server", route, message));
    return timed(async work => {
      try {
        const answered = await worker.fetch(request, batchedEnv(env), ctx);
        // The owner's report names why (the route's own error text), before it is made plain.
        if (answered.status >= 500 && answered.status !== 503) count(await serverErrorReason(answered));
        // A database or code error never reaches the app word for word (error-text.js).
        // An app older than 1.1.2 gets the exercise names it knows (exercise-names-for-app.js).
        const response = await namesForApp(request, withTiming(await withPlainErrors(request, answered), work, route, env, ctx));
        return isStaging(env) ? markStaging(response) : response;
      } catch (error) { count(error); throw error; }
    });
  }
};

// Server-Timing on every answer; the app's API requests also go to the logs,
// and a slow one into the owner's morning report (request-timing.js).
function withTiming(response, work, route, env, ctx) {
  if (route.includes(" /app/api/")) {
    console.log(JSON.stringify({ timing: route, status: response.status, ms: elapsed(work), queries: work.queries, rows_read: work.rowsRead, db_ms: work.dbMs, waits: work.waits }));
    const slow = slowness(work);
    if (slow) ctx?.waitUntil?.(countOpsEvent(env.DB, "slow", route, slow));
  }
  try { response.headers.set("Server-Timing", serverTiming(work)); return response; }
  catch { const copy = new Response(response.body, response); copy.headers.set("Server-Timing", serverTiming(work)); return copy; }
}

// "HTTP 500: D1_ERROR: …" from a JSON error answer's message, else the status alone.
async function serverErrorReason(response) {
  const body = /^application\/json/i.test(response.headers.get("Content-Type") || "") ? await response.clone().json().catch(() => null) : null;
  const why = [body?.message, body?.error, body?.detail].find(v => typeof v === "string" && v.trim());
  return `HTTP ${response.status}` + (why ? ": " + why : "");
}

async function staticRoute(url, request, env) {
  if (url.pathname === "/" || url.pathname === "/cs/") return overviewPage(request);
  if (url.pathname === "/privacy" || url.pathname === "/cs/privacy") return privacyPage(request, { apple: true, email: emailConfigured(env), open: openSignup(env) });
  if (url.pathname === "/terms" || url.pathname === "/cs/terms") return termsPage(request, { pro: paywallOn(env), recipes: env.RECIPES_ENABLED === 'true' });
  if (url.pathname === "/health-data") return healthDataPage(request);
  if (url.pathname === "/support") return supportPage(request, { apple: true, email: emailConfigured(env), open: openSignup(env) });
  if (url.pathname === "/robots.txt") return robotsTxt(request);
  if (url.pathname === "/sitemap.xml") return sitemapXml(request);
  return logoResponse();
}


// What the milestones count (app-milestones.js, share-milestone.js): every
// activity, the days with gym sets logged, and the day the account was made,
// since only what was done since joining Aurin counts, not the history synced from before.
async function milestoneInputs(env,today){
  const [rows,gym,joined]=await Promise.all([
    env.DB.prepare("SELECT source_family,external_id,start_time,end_time,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local','wahoo','google-wearables','apple-health') AND data_type IN ('activity','exercise') AND ((source_family IN ('intervals','local','wahoo') AND data_type='activity') OR (source_family IN ('google-wearables','apple-health') AND data_type='exercise')) AND (record_role IS NULL OR record_role!='duplicate')").bind(env.USER_ID).all().then(r=>r.results||[]).catch(()=>[]),
    trainingGymPlans(env,'2000-01-01',today).catch(()=>({})),
    (env.RAW_DB||env.DB).prepare('SELECT created_at FROM users WHERE id=?').bind(env.USER_ID).first().catch(()=>null)
  ]);
  const since=/^\d{4}-\d{2}-\d{2}/.test(String(joined?.created_at||''))?localDate(String(joined.created_at).replace(' ','T')+(String(joined.created_at).includes('Z')?'':'Z')):'';
  return {rows,since,gymDays:Object.keys(gym).filter(d=>gym[d].logged>0)};
}

// The usual wake time Today or Health worked out for tonight is kept from
// today on (profile-suggestions.js pinUsualWake); the reply leaves it out.
function keepUsualWake(env,ctx,date,profile,tonight){
  const pin=tonight?.wakePin;
  if(!pin)return;
  delete tonight.wakePin;
  if(date===localToday())ctx.waitUntil(pinUsualWake(env.DB,env.USER_ID,profile?.wakeUsual,pin).catch(()=>false));
}
// Today's readiness exactly as /app/api/today computes it (buildToday), from
// only the inputs it needs. fresh skips the short-lived cache: right after an
// Apple Health upload the cached copies are older than the night just sent.
// plan adds what the morning push tells (push.js readinessMessage): the night,
// HRV and resting heart rate against their baseline and the sessions still
// planned today (Intervals.icu, the app's gym plan), as Today shows them.
async function todayReadiness(env, ctx, date, { fresh = false, plan = false } = {}) {
  const internalAuth = internalHeaders();
  const read = path => app.fetch(new Request('https://internal' + path, { headers: internalAuth }), env, ctx).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  const internal = path => handleDashboardApi(new Request('https://internal' + path), env, ctx, new URL('https://internal' + path)).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  const from = shiftDate(date, -30), to = shiftDate(date, 1);
  const [health, fitness, sleep, profile, checkin, daily, gym, doses] = await Promise.all([
    (fresh ? googleDashboard(env.DB, date) : googleHealthFor(env, ctx, date)).catch(() => ({})),
    (fresh ? internal('/app/api/fitness?days=90') : cached(env, ctx, 'fitness:90', () => internal('/app/api/fitness?days=90'))).catch(() => ({})),
    read('/health/sleep?start=' + from + '&end=' + to).then(d => Object.keys(d).length ? intervalsSleep(env,ctx,d,from, to) : d).catch(() => ({})),
    dashboardProfile(env).catch(() => null),
    readinessCheckin(env.DB, date).catch(() => null),
    plan ? read('/analysis/daily?date=' + date) : null,
    plan ? trainingGymPlans(env, date, date).catch(() => ({})) : null,
    // The push's advice holds a hard day back for the recovery time, as Today does (day-decision.js).
    plan && date === localToday() ? loadTrainingDoses(env.DB).catch(() => null) : null
  ]);
  if (date === localToday() && profile) ctx.waitUntil(lockReadiness(env.DB, { date, health, fitness, sleep, profile }).catch(() => false));
  const today = buildToday({ date, hour: localHour(), daily: daily || {}, health, fitness, sleep, profile: profile || {}, checkin, gym: gym?.[date] || null, training: doses ? todayRecovery(doses, { today: date, gym }) : null });
  if (!plan) return today.readiness;
  const planned = todayWorkouts(today.plan);
  const morning = await morningContext(env, { date, health, fitness, sleep, profile, read, ...(doses ? { doses } : {}) }).catch(error => { console.error('Morning advice context failed', error.message); return { tomorrow: [], context: null }; });
  return { ...today.readiness, sleep: today.sleep, hrv: today.hrv, restingHR: today.restingHR, planned, ...morning, ...(today.day?.recovering ? { recovering: true, hardFrom: today.day.hardFrom } : {}) };
}

// What the morning push's advice weighs beside the score (morning-advice.js):
// the last week's activities of any sport, tired legs (Trénink → Svaly), the
// days before with a yellow or red readiness, the form, alcohol in yesterday's
// journal, and tomorrow's planned sessions from Intervals.icu.
// Today (/app/api/today) passes the training doses and tomorrow's day it already
// read, and the journal it started reading with the rest.
async function morningContext(env, { date, health, fitness, sleep, profile, read, doses: loaded, tomorrowDaily: next, journal: journaling }) {
  const tomorrowDate = shiftDate(date, 1);
  const [doses, journal, tomorrowDaily, feeling] = await Promise.all([
    loaded !== undefined ? loaded : loadTrainingDoses(env.DB).catch(() => null),
    journaling !== undefined ? journaling : journalForCoach(env.DB, date).catch(() => null),
    next !== undefined ? next : read('/analysis/daily?date=' + tomorrowDate),
    feelingOf(env.DB, date).catch(() => null)
  ]);
  const activities = (doses?.activities || []).filter(a => a.date).map(a => ({ date: a.date, kind: a.kind, minutes: a.minutes }));
  const legs = doses ? muscleFatigue({ ...doses, now: Date.now() }).groups.find(g => g.id === 'legs')?.state || null : null;
  const zoneOf = d => readinessFor({ date: d, google: health?.wellness || [], intervals: fitness?.wellness || [], sessions: sleep?.sessions || [], profile: profile || {} })?.zone;
  let lowDays = 0;
  while (lowDays < 3 && ['yellow', 'red'].includes(zoneOf(shiftDate(date, -(lowDays + 1))))) lowDays++;
  const row = (fitness?.wellness || []).find(w => w?.id === date);
  const tsb = row ? Number(row.tsb ?? (Number(row.ctl) - Number(row.atl))) : null;
  const alcohol = (journal?.yesterday?.answers || []).some(a => /alkohol|alcohol/i.test(a.item) && a.answer !== 'no');
  const tomorrow = (tomorrowDaily?.training?.planned || []).filter(a => a?.name).map(a => ({ title: a.name, sport: activityKindOf(a.type) }));
  return { tomorrow, context: { activities, legs, lowDays, tsb: Number.isFinite(tsb) ? tsb : null, alcohol, feeling } };
}

// Deník's "Co na tebe působí": the morning metrics (readiness, HRV, resting
// heart rate, sleep, deep sleep) of each day from `from` to `to`, from the
// same inputs as the Health screen (journal-impact.js morningMetrics).
async function journalMornings(env, ctx, from, to) {
  const internalAuth = internalHeaders();
  const read = path => app.fetch(new Request('https://internal' + path, { headers: internalAuth }), env, ctx).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  const internal = path => handleDashboardApi(new Request('https://internal' + path), env, ctx, new URL('https://internal' + path)).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  const end = shiftDate(to, 1);
  const [health, fitness, sleep, profile] = await Promise.all([
    googleHealthFor(env, ctx, to).catch(() => ({})),
    cached(env, ctx, 'fitness:90', () => internal('/app/api/fitness?days=90')).catch(() => ({})),
    read('/health/sleep?start=' + from + '&end=' + end).then(d => withIntervalsSleep(env, d, from, end)).catch(() => ({})),
    dashboardProfile(env).catch(() => null)
  ]);
  return morningMetrics({ from, to, health, fitness, sleep, profile: profile || {} });
}

// The morning readiness push (push.js); it computes the readiness only when a
// push may go out (5–11 local, a device token, nothing sent today).
async function morningPush(env, ctx, options = {}) {
  if (!pushConfigured(env)) return { sent: 0, reason: 'not-configured' };
  // Settings → Oznámení → Ranní připravenost off; the phone keeps its token for the coach.
  const state = await getAthleteState(env.DB).catch(() => null);
  if (state?.notify?.morning === false) { await morningPushNote(env, { reason: 'off' }); return { sent: 0, reason: 'off' }; }
  const withState = r => r ? { ...r, athleteState: state?.status || null, ...(r.context ? { context: { ...r.context, memories: usedMemories(state) } } : {}) } : r;
  // The night, the baselines and today's plan only once the push goes out.
  // Each check in the window leaves why no push went out (sync_status
  // morning_push): "started" left alone means the run was cut off.
  await morningPushNote(env, { reason: 'started' });
  const result = await sendMorningReadiness(env, { readiness: async date => withState(await todayReadiness(env, ctx, date, options)), details: async date => withState(await todayReadiness(env, ctx, date, { ...options, plan: true })), hide: hidesValues(state),
    coach: async () => !paywallOn(env) || proActive(env, await subscriptionRow(env)) })
    .catch(async error => { await morningPushNote(env, { reason: 'error', message: String(error?.message || error).slice(0, 200) }); throw error; });
  await morningPushNote(env, result);
  return result;
}
// Outside the window nothing is written, so the last morning's reason stays.
async function morningPushNote(env, result) {
  if (!env.DB || result?.reason === 'outside-window' || !inMorningWindow(localHour())) return;
  const note = { at: new Date().toISOString(), reason: result?.reason || (result?.sent ? 'sent' : 'not-sent'), ...(result?.score !== undefined ? { score: result.score } : {}), ...(result?.missing ? { missing: result.missing } : {}), ...(result?.message ? { message: result.message } : {}), ...(result?.sent !== undefined ? { sent: result.sent } : {}) };
  await env.DB.prepare("INSERT INTO sync_status(user_id,sync_name,status,details_json,updated_at) VALUES(?,'morning_push',?,?,datetime('now')) ON CONFLICT(user_id,sync_name) DO UPDATE SET status=excluded.status,details_json=excluded.details_json,updated_at=excluded.updated_at").bind(env.DB.userId ?? env.USER_ID, note.reason, JSON.stringify(note)).run().catch(() => null);
}

// The week's summary (coach-week-summary.js): this and the four weeks before
// (for pace-at-same-HR and repeat-missed-weekday checks), the sleep of five
// weeks, gym sets logged, the plan prefs and the load balance at the week's end.
async function weekSummaryFor(env, ctx, internalAuth, start, today) {
  const end = shiftDate(start, 6), last = end < today ? end : today;
  const weekStarts = [shiftDate(start, -28), shiftDate(start, -21), shiftDate(start, -14), shiftDate(start, -7), start];
  const [weeks, sleep, fitness, prefs, setsRow, profile] = await Promise.all([
    coachWeeks(env, ctx, weekStarts),
    coachSleep(env, ctx, internalAuth, end, USUAL_SLEEP_SPAN),
    cached(env, ctx, 'fitness:90', () => handleDashboardApi(new Request('https://internal/app/api/fitness?days=90'), env, ctx, new URL('https://internal/app/api/fitness?days=90')).then(r => r.json())).catch(() => ({})),
    getWeekPlan(env.DB, start).catch(() => null),
    env.DB.prepare("SELECT COUNT(*) AS n FROM strength_sets WHERE user_id=? AND workout_date>=? AND workout_date<=?").bind(env.DB.userId ?? env.USER_ID, start, last).first().catch(() => null),
    dashboardProfile(env).catch(() => null)
  ]);
  const allDays = weeks.flatMap(w => w.days || []);
  const focus = profile ? athleteFocus(profile, today) : null;
  const gymSets = Number(setsRow?.n) || 0;
  return weekSummary({
    start,
    today,
    days: allDays,
    historyDays: allDays,
    sleep: sleep.sessions || [],
    load: loadBalance(fitness?.wellness || [], last),
    prefs,
    gymSets,
    focus
  });
}

// The planner's plain names ("Endurance", "Long workout") do not say the sport: the week's list writes its own
// (workoutTitle, "Long ride"); a plan's workout or a race keeps its name, and so does the gym with lighter legs:
// it is saved as a full body one, not as upper body only.
const ownLabel = x => x.label && (x.role === 'gym_upper' || !Object.values(ROLE_LABELS).includes(x.label)) ? x.label : null;

// Read-only proposal for next Monday (`start`): nothing is written to Training
// until the athlete confirms the draft.
async function sundayNextWeekProposal(env, ctx, internalAuth, nextStart) {
  const today = localToday();
  const [prefs, state, inputs] = await Promise.all([
    getWeekPlan(env.DB, nextStart),
    getAthleteState(env.DB),
    loadCoachInputs(env, ctx, internalAuth, today)
  ]);
  if (!inputs.week.days.some(d => d.date === nextStart)) {
    const extra = await handleDashboardApi(new Request('https://internal/app/api/week?start=' + nextStart), env, ctx, new URL('https://internal/app/api/week?start=' + nextStart));
    const data = await extra.json().catch(() => ({}));
    inputs.week.days.push(...(data.days || []));
  }
  const strain = await weekCheckState(env, inputs, today)
    .then(x => ({ ...x.strain, now: x.strain.level, level: nextStart > today ? Math.max(0, x.strain.level - 1) : x.strain.level }))
    .catch(() => null);
  const plan = await planForWeek(env, ctx, nextStart);
  const [weather, history, triathlon, openWater] = await Promise.all([
    weekForecast(env, ctx, prefs.location, nextStart),
    planningHistory(env, nextStart < today ? nextStart : today, 84),
    inputs.focus?.sport === 'triathlon' ? triathlonHistory(env) : null,
    swimOpenWater(env, inputs.focus, plan.plan)
  ]);
  // A session cut to the week's free time or load gets the plan's workout of that length.
  const proposal = planWorkoutsFit(weekProposal({
    triathlon,
    openWater,
    prefs,
    state,
    start: nextStart,
    today,
    week: withoutPlannedFrom(inputs.week, nextStart),
    fitness: inputs.fitness,
    health: inputs.health,
    focus: inputs.focus,
    weather,
    history,
    plan,
    strain
  }));
  const items = (proposal.items || []).map(x => ({
    date: x.date,
    sport: x.sport === 'strength' ? 'gym' : x.sport,
    minutes: Math.max(15, Math.round(Number(x.minutes) || 45)),
    environment: x.sport === 'gym' ? null : (x.environment || 'outdoor'),
    role: x.role || x.kind || 'endurance',
    focus: x.sport === 'gym' ? null : (ROLE_FOCUS[x.role] || null),
    label: ownLabel(x),
    // The training plan's own workout: saved as proposed (draftWorkoutId).
    ...(x.plan?.workoutId ? { plan: { workoutId: x.plan.workoutId, family: x.plan.family || null, level: x.plan.level ?? null, shiftBy: x.plan.shiftBy || 0, role: x.role || null, minutes: Math.max(15, Math.round(Number(x.minutes) || 45)) } } : {})
  }));
  const planMeta = plan?.pw ? {
    planName: plan.pw.template?.name || null,
    week: plan.pw.week,
    weeks: plan.pw.weeks,
    phase: plan.pw.spec?.phase || null
  } : null;
  const made = { day: today, strain: strain?.now ?? null, planned: await plannedIds(env.DB, nextStart).catch(() => []) };
  return { prefs, state, inputs, plan, weather, history, items, planMeta, made };
}

// The coach's own proposal for next week (Pro): made once a week and kept, so Today's
// card and the chat show the same one. Null when the week cannot follow the athlete
// (coach-week-proposal.js), when it was saved, or when a workout was added since.
async function automaticWeekDraft(env, ctx, internalAuth, nextStart, { keptOnly = false } = {}) {
  if (!await isPro(env) || (await getAthleteState(env.DB)).status !== 'active') return null;
  const today = localToday(), kept = await weekDraftOf(env.DB, nextStart);
  if (kept) {
    if (kept.status !== 'draft' || addedSince(kept.made, await plannedIds(env.DB, nextStart)).length) return null;
    // On a later day the athlete's state is read once more here: saving has no room for it (queries per request).
    if (!kept.made || kept.made.checked === today || kept.made.day >= today || localHour() < 5) return kept;
    const strainNow = await loadCoachInputs(env, ctx, internalAuth, today).then(inputs => weekCheckState(env, inputs, today)).then(x => x.strain.level).catch(() => null);
    const fresh = await readWeekDraft(env.DB, kept.id);
    return fresh.status === 'draft' ? saveWeekDraft(env.DB, { ...fresh, made: { ...fresh.made, checked: today, strainNow } }) : null;
  }
  if (keptOnly) return null;
  // A week with a workout in it is the athlete's: nothing is worked out.
  if ((await plannedIds(env.DB, nextStart)).length) return null;
  const user = env.DB.userId ?? env.USER_ID;
  // One request works it out; a try that made nothing is repeated after half an hour (new data, a cut request).
  const claimed = await env.DB.prepare("INSERT INTO push_log(user_id,kind,local_date) VALUES(?,'coach-week-draft',?) ON CONFLICT(user_id,kind,local_date) DO UPDATE SET sent_at=CURRENT_TIMESTAMP WHERE sent_at<datetime('now','-30 minutes')").bind(user, nextStart).run();
  if (!Number(claimed?.meta?.changes)) return null;
  try {
    const p = await sundayNextWeekProposal(env, ctx, internalAuth, nextStart);
    if (!p.items.length || !proposalPossible({ prefs: p.prefs, history: p.history, days: p.inputs.week.days, start: nextStart, today })) return null;
    // Asked for in the chat meanwhile: that one is the week's proposal.
    const asked = await weekDraftOf(env.DB, nextStart);
    if (asked) return asked.status === 'draft' ? asked : null;
    const usual = usualSessions({ prefs: p.prefs, history: p.history, items: p.items, start: nextStart, today });
    return await saveWeekDraft(env.DB, { chatId: 0, weekStart: nextStart, planMeta: p.planMeta, items: p.items, made: { ...p.made, usual } });
  } catch (error) {
    await env.DB.prepare("DELETE FROM push_log WHERE user_id=? AND kind='coach-week-draft' AND local_date=?").bind(user, nextStart).run().catch(() => {});
    throw error;
  }
}
const weekDraftWords = draft => proposalText({ usual: draft.made?.usual || [], start: draft.weekStart, today: localToday() });

// The race week (coach-race-week.js) of the main race, with the athlete's
// thresholds, weight and level in that sport; null outside its last six days.
async function raceWeekFor(env,ctx){
  const focus=athleteFocus(await dashboardProfile(env).catch(()=>null),localToday()),e=focus?.event;
  if(!RACE_WEEK_SPORTS.includes(e?.sport)||!(e.daysLeft!=null&&e.daysLeft>=0&&e.daysLeft<=RACE_WEEK_DAYS))return null;
  const [thresholds,weight,level]=await Promise.all([cached(env,ctx,'thresholds',()=>athleteThresholds(env)).catch(()=>({})),latestStoredWeight(env.DB,env.USER_ID).catch(()=>null),capabilitiesWithLevel(env.DB,e.sport).then(c=>c.level).catch(()=>null)]);
  return raceWeek({focus,thresholdPace:thresholds?.runThresholdPace??null,ftp:thresholds?.ftp??null,swimCss:thresholds?.swimCss??null,weightKg:weightKg(weight),experience:level});
}

// Today's own plans (made in the app, sent to Wahoo and Intervals.icu) that
// the day coach eases (C1; Petr 2026-11-25: everywhere the same, with "Vrátit
// původní"): once a morning, when the night's data is in (the morning push, or
// from 10:00), each is replaced by the coach's version, so Wahoo and
// Intervals.icu get it too; the coach's push and Today say so, and
// /app/api/coach/eased puts the plans back. A plan from the Intervals.icu
// calendar stays as it is there (the watch and the files still get the
// coach's version, coachTodayVersion).
async function easeTodayPlans(env, ctx) {
  // On with the app that shows the card and its "Vrátit původní" (PLAN_EASE; the redesign's release).
  if (!env.DB || env.PLAN_EASE !== 'true') return { eased: 0, reason: 'off' };
  const db = env.DB, hour = localHour(), date = localToday();
  if (hour >= 11) return { eased: 0, reason: 'off' };
  const logged = kind => db.prepare('SELECT 1 AS sent FROM push_log WHERE user_id=? AND kind=? AND local_date=?').bind(db.userId, kind, date).first().then(Boolean).catch(() => false);
  if (await logged('coach-ease') || !(hour >= 10 || await logged(MORNING_READINESS))) return { eased: 0, reason: 'not-due' };
  const claimed = await db.prepare("INSERT INTO push_log(user_id,kind,local_date) VALUES(?,'coach-ease',?) ON CONFLICT(user_id,kind,local_date) DO NOTHING").bind(db.userId, date).run().then(r => Boolean(Number(r?.meta?.changes)));
  if (!claimed) return { eased: 0, reason: 'already' };
  // Eased already today ("Unavený" → Go lighter): that stays, with its way back.
  if ((await getAthleteState(db).catch(() => null))?.eased?.day === date) return { eased: 0, reason: 'already' };
  return { eased: (await easePlansOn(env, ctx, date, (id, planned) => coachTodayVersion(env, ctx, id, { ...planned.workout, sport: planned.kind }))).length };
}

// Today's own planned sessions not done yet, each replaced by versionOf(id,
// planned) → {workout:{id,name,duration_minutes}, from:{name,minutes}, why}
// (null keeps it), in Wahoo and Intervals.icu too; saved as eased with source,
// so "Vrátit původní" (/app/api/coach/eased) puts them back. The items eased.
async function easePlansOn(env, ctx, date, versionOf, source = null) {
  const db = env.DB;
  const [rows, done] = await Promise.all([
    db.prepare("SELECT external_id,start_time,payload_json FROM health_datapoints WHERE user_id=? AND source_family='local' AND data_type='planned-workout' AND start_time>=? AND start_time<?").bind(db.userId, date, date + 'T23:59:59.999').all().then(r => r.results || []),
    db.prepare("SELECT payload_json FROM health_datapoints WHERE user_id=? AND data_type IN ('activity','exercise') AND start_time>=? AND start_time<? AND (record_role IS NULL OR record_role!='duplicate')").bind(db.userId, date, date + 'T23:59:59.999').all().then(r => r.results || []).catch(() => [])
  ]);
  const json = text => { try { return JSON.parse(text || '{}') || {}; } catch { return {}; } };
  const doneSports = new Set(done.map(r => { const p = json(r.payload_json); return eventSport({ type: p.type || p.sport || p.activityType || '' }); }).filter(Boolean));
  const items = [], used = new Set();
  for (const row of rows) {
    const id = String(row.external_id || '').replace(/^planned:/, ''), event = json(row.payload_json);
    try {
      // A race, a test or one of a joined pair stays as planned; so does a sport already done today.
      if (!id.startsWith('local-') || event.race || event.after || event.next || /\brace\b|závod|zavod|\btest\b/i.test(String(event.name || '')) || doneSports.has(eventSport(event))) continue;
      if ((await localWorkout(db, id))?.status !== 'scheduled') continue;
      const planned = await plannedWorkoutOf(env, ctx, id);
      if (!planned || ['race', 'test'].includes(planned.library?.family)) continue;
      const version = await versionOf(id, planned, event);
      const to = version?.workout?.id;
      // The coach's workout already on the day (another session): nothing is replaced, so nothing is lost.
      if (!to || used.has(to) || await db.prepare('SELECT 1 FROM workout_schedule_links WHERE user_id=? AND workout_id=? AND scheduled_date=? LIMIT 1').bind(db.userId, to, date).first()) continue;
      used.add(to);
      const link = await db.prepare('SELECT sport,workout_id,family,scheduled_date,environment,intervals_external_id FROM workout_schedule_links WHERE user_id=? AND intervals_event_id=? ORDER BY id DESC LIMIT 1').bind(db.userId, id).first();
      const time = /T(\d{2}:\d{2})/.exec(String(event.start_date_local || row.start_time || ''))?.[1];
      const scheduled = await scheduleWorkoutInIntervals(env, db, { workoutId: to, date, confirm: true, environment: link?.environment || planned.workout.environment || 'outdoor', startTime: time && time !== '00:00' ? time : null });
      if (scheduled.status !== 'ok' || !scheduled.eventId) continue;
      // Saved before the plan goes, so a stop on the way still leaves the way back.
      items.push({ from: id, link: link || null, to: scheduled.eventId, fromName: version.from.name, fromMinutes: version.from.minutes, toName: version.workout.name || null, toMinutes: Math.round(Number(version.workout.duration_minutes)) || null, why: version.why });
      await updateAthleteState(db, { eased: { day: date, status: 'eased', items, ...(source ? { source } : {}) } });
      await deletePlannedEvent(env, { eventId: id });
    } catch (error) { console.error('Plan not eased', id, error.message); }
  }
  return items;
}

// The coach's own push (coach-push.js), checked with the morning push: a time
// zone change any time 7–21, the morning signs once after the morning push (or
// from 10:00), the evening before a key session once from 17:00; at most one
// push a local day, on until Settings → Oznámení → Kouč is off.
async function coachPush(env, ctx) {
  if (!pushConfigured(env) || !env.DB) return { sent: 0, reason: 'not-configured' };
  const db = env.DB, now = new Date(), hour = localHour(now), date = localToday(now);
  const devices = await listPushTokens(db);
  if (!devices.length) return { sent: 0, reason: 'no-tokens' };
  let state = await getAthleteState(db);
  // The zone the phone sends (X-Time-Zone): a new one is remembered with how far it moved.
  const zoneName = timeZone();
  if (state.zone?.name !== zoneName) {
    const offset = zone => withTimeZone(zone, () => zoneOffsetMs(now));
    state = await updateAthleteState(db, { zone: { name: zoneName, shift: state.zone?.name ? zoneShiftHours(offset(state.zone.name), offset(zoneName)) : 0, changed: date } });
  }
  if (state.notify?.coach === false || hour < COACH_FROM_HOUR || hour >= COACH_TO_HOUR) return { sent: 0, reason: 'off' };
  const logged = (kind, day) => db.prepare('SELECT 1 AS sent FROM push_log WHERE user_id=? AND kind=? AND local_date=?').bind(db.userId, kind, day).first().then(Boolean);
  const claim = (kind, day) => db.prepare('INSERT INTO push_log(user_id,kind,local_date) VALUES(?,?,?) ON CONFLICT(user_id,kind,local_date) DO NOTHING').bind(db.userId, kind, day).run().then(r => Boolean(Number(r?.meta?.changes)));
  if (await logged(COACH_PUSH, date)) return { sent: 0, reason: 'already-sent' };
  const zoneDue = Boolean(state.zone && Math.abs(state.zone.shift) >= 3 && state.zone.changed >= shiftDate(date, -1) && !(await logged('coach-zone', state.zone.changed)));
  const morningDue = hour < 11 && (hour >= 10 || await logged(MORNING_READINESS, date)) && !(await logged('coach-am', date));
  // On Sunday the evening check waits for the week's summary (from SUMMARY_FROM_HOUR, 19:00), so the claim below does not end it first.
  const sunday = new Date(date + 'T12:00:00Z').getUTCDay() === 0;
  const eveningDue = hour >= (sunday ? SUMMARY_FROM_HOUR : EVENING_FROM_HOUR) && !(await logged('coach-pm', date));
  if (!zoneDue && !morningDue && !eveningDue) return { sent: 0, reason: 'nothing-due' };
  // Each check runs once, so a failing one is not repeated every five minutes.
  if (zoneDue) await claim('coach-zone', state.zone.changed);
  if (morningDue) await claim('coach-am', date);
  if (eveningDue) await claim('coach-pm', date);
  // The coach's own messages are part of Aurin Pro (Notifications concept v3: "Part of Aurin Pro");
  // the morning readiness stays free. Answers to the athlete's own replies still come.
  // Read only when a check is due and after it is claimed, so it runs once, not every 5 minutes.
  if (paywallOn(env) && !proActive(env, await subscriptionRow(env).catch(() => null))) return { sent: 0, reason: 'no-pro' };
  let nudge = zoneDue ? coachNudge({ date, hour, zone: state.zone }) : null;
  // The coach's own chat messages (concept 09 pages 7 and 8): the week's summary on
  // Sunday evening and the race week's first morning; the chat posts them when it opens.
  if (!nudge && eveningDue && sunday && state.posted?.week?.key !== mondayOfDate(date)) {
    const summary = await weekSummaryFor(env, ctx, internalHeaders(), mondayOfDate(date), date).catch(() => null);
    if (summary && (summary.workouts.done || summary.workouts.planned)) nudge = { kind: 'week_summary', title: L('Shrnutí týdne', 'Your week'), body: summary.headline };
  }
  // The plans the coach eased this morning (easeTodayPlans), with "Vrátit původní" on Today.
  if (!nudge && morningDue && state.eased?.day === date && state.eased.status === 'eased' && state.eased.source !== 'skip') nudge = easedPush(state.eased);
  if (!nudge && morningDue) {
    const race = await raceWeekFor(env, ctx).catch(() => null);
    // Once per race: an athlete who does not open the chat is not reminded every morning.
    if (race?.race?.date && state.posted?.race?.key !== race.race.date && await claim('coach-race', race.race.date)) nudge = { kind: 'race_week', raceDate: race.race.date, title: L('Závodní týden', 'Race week'), body: race.text.split('\n\n')[0] };
  }
  if (!nudge && (morningDue || eveningDue) && state.status === 'active') {
    // The coach's inputs when a card has just made them, else only what the push reads.
    const inputs = await cachedOnly(env, 'coach-inputs:' + date) || await loadPushInputs(env, ctx, internalHeaders(), date);
    const upcoming = await upcomingSessions(env, (inputs.week?.days || []).filter(d => d.date >= date && d.date <= shiftDate(date, 1)), ALL_SPORTS);
    const readinessOn = day => readinessFor({ date: day, google: inputs.health?.wellness || [], intervals: inputs.fitness?.wellness || [], sessions: inputs.health?.sleep || [], profile: inputs.profile });
    const readiness = morningDue ? readinessOn(date) : null;
    const easier = morningDue ? easierDayCard({ date, readiness, yesterday: readinessOn(shiftDate(date, -1)), state, trained: trainedOut((inputs.week?.days || []).find(d => d.date === date)) }) : null;
    const recovery = morningDue ? proactiveAdvice({ ...inputs, state, readiness }) : null;
    // The morning verdict only when the coach has something to say (25.1).
    const verdict = easier || recovery ? await todayVerdict(env, ctx, date, state) : null;
    // The evening of a night shift: no "get to bed on time" (readiness.js noBedtime).
    const offBed = eveningDue && noBedtime({ nights: primaryNights(inputs.health?.sleep || []), date, evening: date, signs: await bedtimeSigns(db, date).catch(() => null), tonight: sleepSettings(inputs.profile || {}).tonight });
    nudge = coachNudge({ date, hour, offBed, morning: morningDue, evening: eveningDue, upcoming, sleep: inputs.health?.sleep || [], easier, recovery, verdict });
  }
  if (!nudge) return { sent: 0, reason: 'nothing-to-say' };
  // A swap Today already offers (the easier day, /app/api/coach/check-in) is not replaced by another.
  if (nudge.swap && state.nudge?.day === date && state.nudge.status === 'pending') return { sent: 0, reason: 'swap-offered' };
  if (!(await claim(COACH_PUSH, date))) return { sent: 0, reason: 'already-sent' };
  // "Vyměnit" answers this one (/app/api/coach/nudge).
  // Today shows the same offer until it is answered (/app/api/coach/check-in).
  if (nudge.swap) await updateAthleteState(db, { nudge: { ...nudge.swap, title: nudge.title, day: date, status: 'pending' } });
  // Settings → Oznámení → Skrýt zdravotní údaje: the texts only in `private` (push.js hidesValues).
  const hide = hidesValues(state) ? (nudge.swap ? 'swap' : 'coach') : null;
  let sent = 0;
  for (const device of devices) {
    const result = await sendPush(env, device, { title: nudge.title, body: nudge.body }, { category: nudge.swap ? COACH_SWAP_CATEGORY : COACH_REPLY_CATEGORY, data: { coach: { kind: nudge.kind, date, account: db.userId } }, hide, thread: COACH_THREAD }).catch(error => ({ ok: false, error: error.message }));
    if (result.ok) sent++;
    else if (result.gone) await deletePushToken(db, device.token);
    else console.error('Coach push not delivered', result.status || '', result.reason || result.error || '');
  }
  if (!sent) await db.prepare('DELETE FROM push_log WHERE user_id=? AND kind=? AND local_date=?').bind(db.userId, COACH_PUSH, date).run();
  // Not delivered: the race week may be announced again tomorrow.
  if (!sent && nudge.kind === 'race_week') await db.prepare('DELETE FROM push_log WHERE user_id=? AND kind=? AND local_date=?').bind(db.userId, 'coach-race', nudge.raceDate).run();
  return { sent, kind: nudge.kind };
}

// The water Build-up push: only for athletes who chose Build-up, at most at 14:00
// and 18:00 local, each once a day (push_log), and only when the day is behind.
async function waterPush(env, ctx) {
  if (!pushConfigured(env) || !env.DB) return { sent: 0, reason: 'not-configured' };
  const db = env.DB, now = new Date(), hour = localHour(now), date = localToday(now);
  if (hour !== 14 && hour !== 18) return { sent: 0, reason: 'off' };
  const kind = 'water-' + hour;
  // The job runs every 5 minutes of the hour: the hour's claim (push_log), taken
  // also by athletes not on Build-up, ends the later runs with one row read.
  if (await db.prepare('SELECT 1 FROM push_log WHERE user_id=? AND kind=? AND local_date=?').bind(db.userId, kind, date).first().catch(() => null)) return { sent: 0, reason: 'already-sent' };
  const claimed = await db.prepare('INSERT INTO push_log(user_id,kind,local_date) VALUES(?,?,?) ON CONFLICT(user_id,kind,local_date) DO NOTHING').bind(db.userId, kind, date).run().then(r => Boolean(Number(r?.meta?.changes)));
  if (!claimed) return { sent: 0, reason: 'already-sent' };
  // Nothing sent for a reason that can pass (no answer, no delivery): the claim
  // goes back, so a later run of the hour tries again.
  const release = () => db.prepare('DELETE FROM push_log WHERE user_id=? AND kind=? AND local_date=?').bind(db.userId, kind, date).run().catch(() => null);
  const profile = await dashboardProfile(env).catch(() => null);
  if (profile?.waterMode !== 'build') return { sent: 0, reason: 'not-building' };
  // Oznámení → Pití off on the phone stops this push too.
  const state = await getAthleteState(db).catch(() => null);
  if (state?.notify?.water === false) return { sent: 0, reason: 'off' };
  const devices = await listPushTokens(db);
  if (!devices.length) return { sent: 0, reason: 'no-tokens' };
  const fluids = await handleDashboardApi(new Request('https://internal/app/api/fluids?date=' + date), env, ctx, new URL('https://internal/app/api/fluids?date=' + date)).then(r => r.ok ? r.json() : null).catch(() => null);
  if (!fluids?.target?.ml) { await release(); return { sent: 0, reason: 'no-fluids' }; }
  const nudge = waterNudge({ hour, drunkMl: fluids.hydrationMl, goalMl: fluids.target.ml });
  if (!nudge) return { sent: 0, reason: 'on-track' };
  let sent = 0;
  for (const device of devices) {
    const result = await sendPush(env, device, nudge, { hide: hidesValues(state) ? 'water' : null }).catch(error => ({ ok: false, error: error.message }));
    if (result.ok) sent++;
    else if (result.gone) await deletePushToken(db, device.token);
    else console.error('Water push not delivered', result.status || '', result.reason || result.error || '');
  }
  if (!sent) await release();
  return { sent };
}

// The stretch after a ride, run or swim that has just synced (stretch-push.js),
// in the coach's hours; one of the coach's messages, so part of Aurin Pro.
async function stretchAfter(env, ctx) {
  if (!pushConfigured(env) || !env.DB) return { sent: 0, reason: 'not-configured' };
  const db = env.DB, now = new Date(), hour = localHour(now), date = localToday(now);
  if (hour < COACH_FROM_HOUR || hour >= COACH_TO_HOUR) return { sent: 0, reason: 'off' };
  const state = await getAthleteState(db);
  const read = path => handleDashboardApi(new Request('https://internal' + path, { headers: internalHeaders() }), env, ctx, new URL('https://internal' + path));
  return stretchPush(db, {
    state, date, now: now.getTime(),
    allowed: async () => !paywallOn(env) || proActive(env, await subscriptionRow(env).catch(() => null)),
    today: () => read('/app/api/today').then(r => r.ok ? r.json() : null),
    send: async ({ sport, ...alert }) => {
      let sent = 0;
      for (const device of await listPushTokens(db)) {
        const result = await sendPush(env, device, alert, { category: STRETCH_CATEGORY, data: { stretch: { date, sport, account: db.userId } }, hide: hidesValues(state) ? 'stretch' : null, thread: COACH_THREAD }).catch(error => ({ ok: false, error: error.message }));
        if (result.ok) sent++;
        else if (result.gone) await deletePushToken(db, device.token);
        else console.error('Stretch push not delivered', result.status || '', result.reason || result.error || '');
      }
      return sent;
    }
  });
}

// Today's verdict (day-verdict.js) as the morning push and Today give it: on
// a day it calls hard, the coach's morning push and Today's easier-day and
// break cards stay silent (audit 2026-11-06, 25.1). Read only on a morning one
// of them has something to say, and kept for the cache's minutes.
async function todayVerdict(env, ctx, date, state) {
  const value = await cached(env, ctx, 'day-verdict:' + date, async () => {
    const [r, day] = await Promise.all([todayReadiness(env, ctx, date, { plan: true }), readDayDecision(env.DB, env.USER_ID, date).catch(() => null)]);
    const key = dayVerdict({ ...r, athleteState: state?.status || null, context: r?.context ? { ...r.context, memories: usedMemories(state) } : null, date })?.key || null;
    // A hard day held back for the recovery time (day-decision.js) is steady, as Today says.
    return { key: day?.recovering && key === 'hard' ? 'steady' : key };
  }).catch(() => null);
  return value?.key || null;
}

// The coach's push and Today's swap read every sport (audit 25.4); the week's revision rides and runs.
const ALL_SPORTS = ['ride', 'run', 'swim', 'gym'];
// The sessions of `sports` planned on `days` (/app/api/week days), with the
// kind and place of the workout behind each: [{eventId, date, sport, name,
// minutes, kind, environment, done}]. done: a session of that sport is
// already done that day. A gym session's kind is "gym".
async function upcomingSessions(env, days, sports = ['ride', 'run']) {
  const links = new Map(), upcoming = [];
  for (const d of [...days].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const a of (d.daily?.training?.planned || [])) {
      const sport = sportOf(a); if (!sports.includes(sport) || !String(a.id || '').startsWith('planned:')) continue;
      const done = (d.daily?.training?.completed || []).some(c => sportOf(c) === sport);
      if (sport === 'gym') { upcoming.push({ eventId: a.id, date: d.date, sport, name: a.name || null, minutes: Math.round((Number(a.durationHours) || 1) * 60), kind: 'gym', done }); continue; }
      const id = String(a.id).replace(/^planned:/, '');
      const link = links.get(id) ?? await env.DB.prepare('SELECT workout_id,environment FROM workout_schedule_links WHERE user_id=? AND intervals_event_id=? ORDER BY id DESC LIMIT 1').bind(env.USER_ID, id).first().catch(() => null); links.set(id, link);
      const workout = link?.workout_id ? await getWorkout(env.DB, link.workout_id).catch(() => null) : null;
      // A swim without a chosen place: the generator picks it (pool unless open water is due).
      upcoming.push({ eventId: 'planned:' + id, date: d.date, sport, name: a.name || workout?.name || null, minutes: Math.round((Number(a.durationHours) || Number(workout?.duration_minutes) / 60 || 1) * 60), kind: workout?.family === 'openers' || /^(pre-race openers|předzávodní aktivace|aktivace před závodem)/i.test(String(a.name || workout?.name || '').trim()) ? 'openers' : kindOfSystem(workout?.primary_system || a.name, 'endurance'), environment: link?.environment || (sport === 'swim' ? 'auto' : /virtual/i.test(String(a.type || '')) ? 'indoor' : 'outdoor'), done,
        // A race, a test or one of a joined pair (restDayOffer keeps these).
        ...((a.race ?? a.payload?.race) === true || (a.after ?? a.payload?.after) || (a.next ?? a.payload?.next) || ['race', 'test'].includes(workout?.family) ? { fixed: true } : {}) });
    }
  }
  return upcoming;
}

// A workout of c.kind for c {date, sport, environment, minutes}, from the
// generator: {workoutId, name, minutes, kind}, or null.
async function generateReplacement(env, ctx, c) {
  const generateUrl = new URL('https://internal/app/api/workouts/generate');
  const response = await handleDashboardApi(new Request(generateUrl, { method: 'POST', headers: { Origin: generateUrl.origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ date: c.date, sport: c.sport, environment: c.environment, availabilityMinutes: c.minutes, focus: FOCUS_OF[c.kind] || null, userInitiated: true }) }), env, ctx, generateUrl, { signedIn: true }).catch(() => null);
  const g = response ? await response.json().catch(() => null) : null;
  return g?.status === 'ok' && g.workout?.id ? { workoutId: g.workout.id, name: g.workout.name, minutes: Math.round(Number(g.workout.duration_minutes) || c.minutes), kind: kindOfSystem(g.workout.primary_system, c.kind), ...(g.workout.ai?.aiGenerated ? { aiGenerated: true } : {}), ...(g.eased ? { eased: g.eased } : {}) } : null;
}

// c.to.workoutId on c.date in place of the planned session c.eventId: the new
// event, or null when that session is no longer on that day.
// A local workout deleted in the app (its sync to Intervals.icu may still have failed).
// A local workout there and not deleted (Undo put it back on an earlier tap).
async function localWorkoutBack(env, id) {
  const row = await env.DB.prepare('SELECT status FROM local_workouts WHERE user_id=? AND id=?').bind(env.USER_ID, String(id).replace(/^planned:/, '')).first().catch(() => null);
  return Boolean(row) && row.status !== 'deleted';
}
async function localWorkoutGone(env, id) {
  return (await env.DB.prepare('SELECT status FROM local_workouts WHERE user_id=? AND id=?').bind(env.USER_ID, String(id).replace(/^planned:/, '')).first().catch(() => null))?.status === 'deleted';
}
async function replacePlannedSession(env, c, onScheduled = null) {
  const id = String(c.eventId).replace(/^planned:/, ''), event = await env.DB.prepare("SELECT start_time FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local') AND data_type='planned-workout' AND external_id=?").bind(env.USER_ID, 'planned:' + id).first();
  if (!event || String(event.start_time).slice(0, 10) !== c.date) return null;
  // The new session keeps the time of day the old one had.
  const time = String(event.start_time).slice(11, 16);
  const scheduled = await scheduleWorkoutInIntervals(env, env.DB, { workoutId: c.to.workoutId, date: c.date, confirm: true, environment: c.environment, startTime: /^\d\d:\d\d$/.test(time) && time !== '00:00' ? time : null });
  onScheduled?.(scheduled);
  // The same workout already on that day is that event itself: it stays.
  if (String(scheduled.intervalsEventId || '') !== id) await deletePlannedEvent(env, { eventId: id });
  return scheduled;
}

// A confirmed change of the plan (an eased day, a session moved, swapped or
// skipped, an undo) reaches the calendar, Intervals.icu and the watch: a
// session the plan had put on a changed day and that is still scheduled there
// is replaced by the plan's new one, or deleted when the day has none now.
// Anything else on the day stays, and so does a day with nothing scheduled
// (prověrka tréninků 2026-12-18, bod 5). `before` is the plan's sessions
// (planSessionsOn) read before the change: all of them, also those already in
// the calendar (calendar:true), or null when a week could not be read, and
// then nothing is touched.
const planDaysAhead=today=>Array.from({length:14},(_,i)=>shiftDate(today,i));
// `left` (training-plans.js) for a plan whose days or week change now: this week's sessions go to the days from today on,
// or from tomorrow when today's are done, and what is done or skipped is not placed again. Never before the day the plan
// starts on. Null when nothing of the week is behind: before the plan starts and on a Monday not trained yet.
async function relaid(env,ctx,plan,today){
  const monday=mondayOfDate(today),tomorrow=shiftDate(today,1),before=leftOf(plan,monday),first=before?.from||(plan.firstDay>monday?plan.firstDay:monday);
  if(plan.startDate>today||first>tomorrow)return null;
  const from=day=>[day,first].sort().at(-1),since=before?.start?{start:before.start}:{};
  if(plan.sport==='gym'){
    const rows=await env.DB.prepare("SELECT DISTINCT substr(workout_date,1,10) AS d FROM strength_sets WHERE user_id=? AND completed=1 AND workout_date>=? AND workout_date<?").bind(env.USER_ID,first,tomorrow).all().then(r=>r.results||[]);
    const done=rows.map(r=>r.d),start=from(done.includes(today)?tomorrow:today);
    if(start===monday)return null;
    const prefs=await getWeekPlan(env.DB,today);
    return {[monday]:{from:start,...since,gym:(before?.gym||0)+done.length,...(before?.tested||done.some(d=>gymPhaseFor(plan,d,prefs.days)?.test)?{tested:true}:{})}};
  }
  const sports=planSports(plan),done=new Set((await Promise.all(sports.map(async sport=>(await planSportDates(env,{sport},monday,tomorrow,{completedOnly:true})).map(d=>sport+d)))).flat());
  const trained=sports.some(s=>done.has(s+today));
  // As planned, the skipped sessions too: a skipped one is not to come back on another day.
  const edits=Object.entries(plan.edits||{}),skipped=new Set([...edits.filter(([,e])=>e.skip).map(([d])=>d),...(plan.moves||[]).filter(m=>!m.to).map(m=>m.from)]);
  const targets=await computeWeekTargets(env,ctx,monday,null,{calendar:true,asOf:trained?tomorrow:today,preview:{...plan,edits:Object.fromEntries(edits.filter(([,e])=>!e.skip))}});
  const week=[...(targets.past||[]),...(targets.items||[])].filter(x=>x.plan&&sports.includes(x.sport)),isDone=x=>done.has(x.sport+x.date);
  const start=from(trained&&week.every(x=>x.date!==today||isDone(x))?tomorrow:today);
  if(start===monday)return null;
  const kept=week.filter(x=>['quality','test','long'].includes(x.plan.kind)&&(isDone(x)||skipped.has(x.date))).map(x=>({date:x.date,kind:x.plan.kind,sport:x.sport,family:x.plan.family??null,level:x.plan.level??null,...(isDone(x)?{}:{skipped:true})}));
  return {[monday]:{from:start,...since,done:[...(before?.done||[]),...kept]}};
}
async function planSessionsOn(env,ctx,dates){
  const weeks=[...new Set(dates.map(mondayOfDate))];
  const targets=await Promise.all(weeks.map(w=>computeWeekTargets(env,ctx,w,null,{calendar:true}).catch(()=>null)));
  if(targets.some(t=>!t))return null;
  return targets.flatMap(t=>(t.items||[]).filter(x=>x.plan?.workoutId&&dates.includes(x.date)));
}
async function syncPlanEvents(env,ctx,plan,dates,before){
  const sports=planSports(plan);
  const after=await planSessionsOn(env,ctx,dates);
  if(!before||!after)return 1;
  const at=(list,date,sport)=>list.find(x=>x.date===date&&x.sport===sport&&(x.slot||0)===0)?.plan?.workoutId||null;
  let failed=0;
  const sorted=[...dates].sort();
  const read=await env.DB.prepare("SELECT sport,workout_id,environment,intervals_event_id,scheduled_date FROM workout_schedule_links WHERE user_id=? AND scheduled_date>=? AND scheduled_date<=? AND intervals_event_id IS NOT NULL").bind(env.USER_ID,sorted[0],sorted.at(-1)).all().catch(()=>null);
  if(!read)return 1;
  const links=read.results||[];
  {
    for(const link of links){
      const date=link.scheduled_date;
      if(!dates.includes(date)||!sports.includes(link.sport))continue;
      const was=at(before,date,link.sport),now=at(after,date,link.sport);
      if(!was||was!==link.workout_id||now===was)continue;
      const eventId='planned:'+String(link.intervals_event_id).replace(/^planned:/,'');
      try{
        if(now)await replacePlannedSession(env,{eventId,date,environment:link.environment||'outdoor',to:{workoutId:now}});
        else await deletePlannedEvent(env,{eventId});
      }catch(error){failed++;console.error('Plan event not updated',date,error?.message||error);}
    }
  }
  return failed;
}

// "Kontrola týdne" (week-check.js): the athlete's state (today's readiness, the
// two days before it, how hard the last sessions felt, the form today), the
// wellness row the form is carried from and the load done since it.
async function weekCheckState(env,inputs,today){
  const days=inputs.week?.days||[],wellness=inputs.fitness?.wellness||[];
  // Today's check-in ("I'm ill") counts as everywhere else (point 8 of the review).
  const readinessOf=date=>readinessFor({date,google:inputs.health?.wellness||[],intervals:wellness,sessions:inputs.health?.sleep||[],profile:inputs.profile,checkin:date===today?inputs.checkin||null:null});
  const now=readinessOf(today),readiness={score:now?.score??null,zone:now?.zone||null};
  const past=[shiftDate(today,-1),shiftDate(today,-2)].map(date=>({date,zone:readinessOf(date)?.zone||null}));
  // The effort given anywhere: the library workout's survey (its kind known),
  // "Jak to šlo?" and the RPE in Intervals.icu (the kind from the ride's
  // intensity or name). An effort of unknown kind counts only from 9.
  const efforts=[],[given,reflections]=await Promise.all([recentWorkoutFeedback(env.DB,shiftDate(today,-3)).catch(()=>[]),listReflections(env.DB,{limit:8}).catch(()=>[])]);
  for(const f of given)if(Number(f.rpe)>0&&f.date<today)efforts.push({date:f.date,rpe:Number(f.rpe),kind:f.system?kindOfSystem(f.system):null});
  for(const x of reflections)if(Number(x.rpe)>0&&x.date>=shiftDate(today,-3)&&x.date<today&&!efforts.some(e=>e.date===x.date))efforts.push({date:x.date,rpe:Number(x.rpe),kind:null});
  for(const d of days.filter(d=>d.date>=shiftDate(today,-3)&&d.date<today))for(const a of d.daily?.training?.completed||[]){
    const rpe=Number(a.rpe??a.payload?.icu_rpe??a.payload?.perceived_exertion);if(!(rpe>0)||efforts.some(e=>e.date===d.date))continue;
    const raw=Number(a.intensityFactor??a.payload?.icu_intensity),fi=raw>3?raw/100:raw;
    efforts.push({date:d.date,rpe,kind:fi>=.88?'threshold':fi>=.8?'tempo':fi>0?'endurance':null});
  }
  const start=[...wellness].filter(w=>w?.id<today&&Number.isFinite(Number(w.ctl))&&Number.isFinite(Number(w.atl))).sort((a,b)=>String(a.id).localeCompare(String(b.id))).at(-1);
  const row=wellness.find(w=>w?.id===today)||start,tsb=row?Number(row.tsb??(Number(row.ctl)-Number(row.atl))):null;
  const done={};
  if(start)for(const d of days.filter(d=>d.date>start.id&&d.date<=today))done[d.date]=Number(d.daily?.training?.actualTss)||(d.daily?.training?.completed||[]).reduce((n,a)=>n+(Number(a.tss)||0),0);
  const strain=strainOf({today,readiness,past,efforts,tsb:Number.isFinite(tsb)?tsb:null});
  return {readiness,strain,done,past,start:start?{date:start.id,ctl:Number(start.ctl),atl:Number(start.atl)}:null};
}
// "2 easy days" (week-check.js overloadOf) for the morning check: the last seven
// mornings (state: weekCheckState, which has three of them), the load of 7 days
// against the usual 28 and the sessions of the last 7 days ridden or run at an
// intensity of 0.8 and more.
function weekCheckOverload(inputs,today,state){
  const days=inputs.week?.days||[],wellness=inputs.fitness?.wellness||[];
  const known=new Map([[today,state.readiness.zone],...state.past.map(p=>[p.date,p.zone])]);
  const mornings=Array.from({length:7},(_,i)=>shiftDate(today,-i)).map(date=>({date,zone:known.has(date)?known.get(date):readinessFor({date,google:inputs.health?.wellness||[],intervals:wellness,sessions:inputs.health?.sleep||[],profile:inputs.profile})?.zone||null}));
  let hard=0;
  for(const d of days.filter(d=>d.date>shiftDate(today,-7)&&d.date<=today))for(const a of d.daily?.training?.completed||[]){const raw=Number(a.intensityFactor??a.payload?.icu_intensity);if((raw>3?raw/100:raw)>=.8)hard++;}
  return overloadOf({today,mornings,load:workloadMetrics(wellness,shiftDate(today,-1)).acwr.level,hard,taper:racePhase(inputs.focus?.event?.daysLeft,inputs.focus?.event)==='taper'});
}
// The planned sessions of `days` (rides and runs with their workout's kind,
// gym sessions), as week-check.js reads them; a race or a test stays.
async function weekCheckSessions(env,days){
  // Swims too (point 8 of the training review): the check eases or moves them as rides and runs.
  const rides=await upcomingSessions(env,days,['ride','run','swim']),out=[];
  for(const d of days)for(const a of d.daily?.training?.planned||[]){
    const id=String(a.id||'');if(!id.startsWith('planned:'))continue;
    const sport=sportOf(a),minutes=Math.round((Number(a.durationHours)||1)*60),tss=Number(a.tss)||null;
    // calendar: a session from the Intervals.icu calendar, which a change cannot put back (two easy days leave it).
    const calendar=!id.startsWith('planned:local-');
    if(sport==='gym'){out.push({id,date:d.date,sport,minutes,tss,name:a.name||null,kind:'gym',...(calendar?{calendar}:{})});continue;}
    const r=rides.find(x=>x.eventId===id);if(!r)continue;
    out.push({id,date:d.date,sport:r.sport,minutes:r.minutes,tss,name:r.name,kind:r.kind==='endurance'?kindOfPlanned({sport:r.sport,name:r.name,minutes:r.minutes}):r.kind,environment:r.environment,fixed:Boolean(r.fixed)||/race|závod|zavod|\btest\b/i.test(String(a.name||'')),...(calendar?{calendar}:{})});
  }
  return out;
}
// May `date` take a moved session: the athlete hasn't set it as a day off.
async function weekCheckFreeOn(env,dates){
  // Each week's plan read side by side: one database trip, not one per week in a row.
  const weeks=[...new Set(dates.map(mondayOfDate))];
  const plans=new Map(await Promise.all(weeks.map(async w=>[w,await getWeekPlan(env.DB,w).catch(()=>null)]))),free=new Set();
  for(const date of dates){const p=plans.get(mondayOfDate(date));if(!p||availabilityOn(p,date).minutes!==0)free.add(date);}
  return date=>free.has(date);
}
// The stretching put in place of a session: its length on the card.
const stretchMinutes=()=>describeRecovery({kind:'stretch',items:recoveryRoutine({}).items}).minutes;

// Load targets of a week: CTL and daily load from Intervals.icu wellness, what
// is done or planned per day from D1, then the shared calculation.
const sportOfType=t=>{t=String(t||'').toLowerCase();return /weight|strength/.test(t)?'gym':/ride|cycl|bike/.test(t)?'ride':/run/.test(t)?'run':null;};
// Intervals.icu nights for a sleep answer, the wellness log cached for 5 minutes
// (an empty or failed answer is not cached, so it is asked again next time).
function intervalsSleep(env,ctx,data,start,end){
  return withIntervalsSleep(env,data,start,end,intervalsFetch(env),(s,e)=>cached(env,ctx,'intervals-wellness:'+s+':'+e,async()=>{
    const wellness=await intervalsWellness(env,s,e);
    if(!wellness.length)throw new Error('no wellness');
    return wellness;
  },{ttl:300}));
}

// original: also the same week of the plan as it was made (targets.original, its items), for planChanges.
// preview: the week as a plan not started yet would make it (planFirstWeek); a race ahead of the plan it replaces goes with that plan.
// look: only looked at, so the running plan is neither reviewed nor changed.
// asOf: the day the week is looked at from, instead of today (relaid).
async function computeWeekTargets(env,ctx,start,prefs,{original=false,calendar=false,preview=null,look=false,asOf=null}={}){
  // Without prefs (the plan's week, the plan proposal) the saved week plan decides.
  prefs=prefs||await getWeekPlan(env.DB,start);
  const end=shiftDate(start,7),today=asOf||localToday();
  // None of these needs another's answer: started together they share database
  // trips (d1-batch.js), one after another each was a trip of its own.
  const rowsLoading=env.DB.prepare("SELECT data_type,source_family,start_time,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local','wahoo','google-wearables','apple-health') AND data_type IN ('planned-workout','activity','exercise') AND ((source_family IN ('intervals','local','wahoo') AND data_type IN ('planned-workout','activity')) OR (source_family IN ('google-wearables','apple-health') AND data_type='exercise')) AND start_time>=? AND start_time<? AND (record_role IS NULL OR record_role!='duplicate')").bind(env.USER_ID,shiftDate(start,-1),shiftDate(end,1)).all().catch(()=>({results:[]})),
    gymDaysLoading=env.DB.prepare("SELECT DISTINCT workout_date FROM strength_sets WHERE user_id=? AND workout_date>=? AND workout_date<?").bind(env.USER_ID,start,end).all().catch(()=>({results:[]})),
    historyLoading=planningHistory(env,start,84).catch(()=>[]),raceLoading=planRacesNear(env.DB,today).then(races=>preview?races.filter(r=>r.date<=today):races).catch(()=>[]),planLoading=planForWeek(env,ctx,start,{preview,look}),
    healthLoading=googleHealthFor(env,ctx,today).catch(()=>({})),
    // The version first: a slow database must not use up the forecast's 2.5 s (WEATHER_WAIT_MS).
    // A week looked at before its plan starts can be past any forecast (16 days).
    weatherLoading=(preview||look)&&start>shiftDate(today,15)?{}:cacheVersion(env.DB).then(()=>weekForecast(env,ctx,prefs.location,start)).catch(()=>({}));
  // Awaited below; a failure before that is not left unhandled.
  planLoading.catch(()=>{});
  const fitness=await cached(env,ctx,'fitness:42',()=>handleDashboardApi(new Request('https://internal/app/api/fitness?days=42'),env,ctx,new URL('https://internal/app/api/fitness?days=42')).then(r=>r.json())).catch(()=>({}));
  const wellness=(fitness.wellness||[]).filter(r=>r.id<=today),ctl=[...wellness].reverse().find(r=>Number(r.ctl)>0)?.ctl;
  const loadOn=date=>{const r=wellness.find(x=>x.id===date);return Number(r?.ctlLoad??r?.atlLoad??r?.load)||0;};
  let lastWeekLoad=0;for(let i=-7;i<0;i++)lastWeekLoad+=loadOn(shiftDate(start,i));
  const rows=(await rowsLoading).results||[];
  const gymDays=new Set(((await gymDaysLoading).results||[]).map(r=>r.workout_date));
  const days=Array.from({length:7},(_,i)=>({date:shiftDate(start,i),done:loadOn(shiftDate(start,i)),planned:0,sports:[]}));
  // Running this week so far: done runs, and planned ones still ahead or today (committedRunMinutes).
  const runOn={};
  for(const r of rows){
    // calendar: the plan's sessions also where the calendar already has one (syncPlanEvents): its planned rows count nowhere.
    if(calendar&&r.data_type==='planned-workout')continue;
    let p={};try{p=JSON.parse(r.payload_json||'{}');}catch{}const d=days.find(x=>x.date===localDate(r.start_time));if(!d)continue;
    const sport=sportOfType((r.source_family==='google-wearables'||r.source_family==='apple-health')?{WEIGHTLIFTING:'weight',WEIGHTS:'weight',STRENGTH_TRAINING:'weight',RUNNING:'run',BIKING:'ride'}[p.exercise?.exerciseType]:p.type);
    if(r.data_type==='planned-workout'&&!/nutrition/i.test(String(p.name||'')+' '+String(p.category||''))){d.planned+=Number(p.icu_training_load)||0;}
    if(sport==='run'){const m=runOn[d.date]||={planned:0,done:0};if(r.data_type==='planned-workout')m.planned+=(Number(p.moving_time)||0)/60;else m.done+=activityFromRow(r)?.minutes||0;}
    if(sport&&!/nutrition/i.test(String(p.name||'')))d.sports.push(sport);}
  for(const d of days)if(gymDays.has(d.date))d.sports.push('gym');
  const runCommitted=days.reduce((n,d)=>n+committedRunMinutes(d.date,today,runOn[d.date]?.planned,runOn[d.date]?.done),0);
  // The forecast decides outdoor or indoor (and so the length) unless the athlete chose.
  const weather=await weatherLoading;
  const history=await historyLoading,runCap=weeklyRunCap(history,start),rideCap=weeklyRideCap(history,start,{ctl,today});
  const plan=await planLoading,novice=noviceSports(history,start,{ctl,beginner:plan.beginner,today});
  const hrvDown=hrvWeekTrendDown(hrvSourceRows(wellness,(await healthLoading)?.wellness,start),start),focus=withPlanRaces(athleteFocus(await dashboardProfile(env).catch(()=>null),today),await raceLoading),event=plan.plan?null:focus.event,eventDate=event?.date||null,taperDays=event?.taperDays??7;
  const build=p=>{
    const roles=rolesAfterRace(planWeekRoles(prefs.days,{...p.roles,...roleTime(prefs,start)}),start,focus);
    const make=asOf=>{
      // The week's past days as planned (planWholeWeek): a session still in the
      // calendar or one done there does not hide the plan's own one.
      const of=asOf<today?days.map(d=>d.date<today?{...d,sports:[]}:d):days;
      const t=weekTargets({roles,ctl,lastWeekLoad,weekLoads:weekLoadsBefore(wellness,start),hrvDown,rampRate:[...wellness].reverse().find(r=>Number.isFinite(Number(r.rampRate)))?.rampRate??null,days:of,today:asOf,weekStart:start,plan:p.load,eventDate,taperDays});
      // A plan needs its sessions even before there is a fitness history.
      return plan.plan&&t.status!=='ok'?estimatedTargets(roles,start,asOf,of,history):t;
    };
    const {targets,past}=plan.plan?planWholeWeek(make,t=>p.apply(t,{novice}),start,today):{targets:p.apply(make(today)),past:[]};
    const capped=capWeekTargets(capRideLength(capRunVolume(easeNovice(targets,novice),runCap,runCommitted),rideCap),prefs,[],weather);
    const out=planWorkoutsFit(withHeld(capped,p.plan?.holds?.[start],prefs,p.plan?.edits));
    return past.length?{...out,past}:out;
  };
  // Monday: the plan follows the trend of the week before (planTrendCheck); changed, the week is built again.
  if(!preview&&!look&&plan.plan&&start===mondayOfDate(today)&&!(plan.plan.trendChecked>=start)){
    const rows=hrvSourceRows(wellness,(await healthLoading)?.wellness,start);
    // A day without the values yet is no rested day: the last one that has them.
    const last=wellness.findLast(r=>Number(r.ctl)>0&&Number(r.atl)>0),tsb=last?Number(last.ctl)-Number(last.atl):null;
    const offer=!hrvDown&&tsb!=null&&tsb>=RESTED_TSB?holdWeek(build(plan),prefs):null,hold=offer&&!recentlyIll(await getAthleteState(env.DB).catch(()=>null),start)?offer:null;
    const changed=await planTrendCheck(env,plan.plan,start,{hrvDown,hrv:hrvDown?hrvTrend(rows,start,wellness):null,thresholdPace:plan.thresholdPace,race:{hold,longest:history.some(d=>d.daily?.training?.completed?.length)?plan.plan.sport==='run'?runCap.longest||runCap.single:rideCap&&(rideCap.longest||rideCap.single):null,novice:Boolean(rideCap?.novice),freeMinutes:longestFree(prefs),ftp:plan.ftp,weight:plan.weight}}).catch(()=>null);
    if(changed)return computeWeekTargets(env,ctx,start,prefs,{original,calendar});
  }
  const targets=build(plan);
  // Before the start: a ride plan's FTP test the week has no room for (the card on the plan's page).
  if(preview?.sport==='ride'&&plan.roles.test&&!novice.ride){
    const past=days.findIndex(d=>d.date>=today),from=past+(past>=0&&days[past].date===today&&days[past].done&&days[past].sports.includes('ride')?1:0);
    targets.testRoom=testRoom(prefs.days,freeMinutes(prefs),plan.roles.test.minutes,{sport:'ride',max:getTemplate(preview.templateId).days[1],from:Math.max(from,plan.roles.test.from||0),fixedDays:prefs.ownDays===true,
      rolesOf:(list,minutes)=>rolesAfterRace(planWeekRoles(list,{...plan.roles,...roleTime(prefs,start),minutes}),start,focus),calendar:(prefs.availability||[]).map(a=>a?.calendarMinutes),
      open:i=>!(prefs.sessions?.[`${i}|ride|0`]?.minutes<plan.roles.test.minutes)});
  }
  return original&&plan.original?{...targets,original:build(plan.original).items}:targets;
}
// The first week of a ride, run, swim or multisport plan before it starts, session by
// session: the same week planner as the running plan's weeks, with the week as
// it will be then (weekOnceStarted). Reads only; nothing is saved.
async function planFirstWeek(env,ctx,plan,{usual,prefs,firstWeek=1}){
  const monday=shiftDate(plan.startDate,(firstWeek-1)*7);
  const targets=await computeWeekTargets(env,ctx,monday,await weekOnceStarted(env,prefs,usual,monday),{calendar:true,preview:plan}),sports=planSports(plan);
  const first=(targets.items||[]).filter(x=>sports.includes(x.sport)&&(plan.sport==='triathlon'||(x.slot||0)===0)&&x.plan&&x.minutes>0&&(!plan.firstDay||x.date>=plan.firstDay))
    .map(x=>({date:x.date,sport:x.sport,label:planName(x.label),minutes:Math.round(x.minutes),...(['quality','test','race'].includes(x.plan.kind)?{key:true}:{})}));
  return {first,...(targets.testRoom?{testRoom:targets.testRoom}:{})};
}
// The week of `monday` once the start has saved `usual` (the usual week with the plan's days; `prefs` before it): week B's
// time, the calendar and what the athlete changed in that week alone stay as they are.
async function weekOnceStarted(env,prefs,usual,monday){
  const week=await getWeekPlan(env.DB,monday),own=key=>JSON.stringify(week[key]??null)!==JSON.stringify(prefs[key]??null);
  const days=['days','sessions','bricks'].some(own)?week:usual;
  return {...week,ownDays:days===week,days:days.days,sessions:days.sessions,bricks:days.bricks,longDay:own('longDay')?week.longDay:usual.longDay};
}
// Fitness now (CTL), for the plan's estimate and its result.
async function currentCtl(env,ctx){
  const fitness=await cached(env,ctx,'fitness:42',()=>handleDashboardApi(new Request('https://internal/app/api/fitness?days=42'),env,ctx,new URL('https://internal/app/api/fitness?days=42')).then(r=>r.json())).catch(()=>({}));
  const today=localToday(),row=[...(fitness.wellness||[])].reverse().find(r=>r.id<=today&&Number(r.ctl)>0);
  return row?Math.round(Number(row.ctl)):null;
}
// Weekdays (0 = Monday) of a sport in the week plan's days, and the days the athlete chose.
// A multisport plan's days: those with any of its sports (`of`: a sport, or {template, sports}).
const sportDays=(days,of)=>(days||[]).map((d,i)=>planSports(of).some(s=>(d||[]).includes(s))?i:null).filter(i=>i!=null);
const chosenDays=list=>{const out=[...new Set((Array.isArray(list)?list:[]).map(Number).filter(n=>Number.isInteger(n)&&n>=0&&n<=6))].sort();return out.length?out:null;};
// The free time a plan preview works with: the usual week, and week B with shift work.
const planTimeOf=prefs=>({availability:prefs?.availability||[],availabilityB:prefs?.availabilityB||null,alternate:prefs?.alternate||null});
// The minutes of seven weekdays from the app ([60, null, …]); null: no limit that day.
function minutesList(list){
  if(!Array.isArray(list)||list.length!==7)throw new Error(L('Zadej čas pro všech sedm dní.', 'Enter the time for all seven days.'));
  return list.map(m=>{if(m==null||m==='')return {minutes:null};const n=Math.round(Number(m)/5)*5;if(!(n>=0&&n<=600))throw new Error(L('Čas na den je 0 až 10 hodin.', 'The time for a day is 0 to 10 hours.'));return {minutes:n};});
}
// The usual time per weekday keeps each day's window, only its minutes change.
const withMinutes=(availability,list)=>Array.from({length:7},(_,i)=>({...(availability?.[i]||{}),minutes:list[i].minutes}));
// A plan's sports on exactly the chosen days of the usual week: a multisport
// plan spreads its sports over those days again (`plan`: its picked sports).
function planOnDays(prefs,template,plan,chosen){
  if(template.sport!=='triathlon')return withSportDays(prefs,template.sport,chosen);
  const sports=planSports({...(plan||{}),template}),days=(prefs?.days||[]).map(d=>(d||[]).filter(x=>!sports.includes(x)));
  return planDays(template,{...prefs,days},null,plan?.sports,chosen);
}
// The sport on exactly the chosen days of the usual week.
function withSportDays(prefs,sport,chosen){
  const days=Array.from({length:7},(_,i)=>(prefs?.days?.[i]||[]).filter(x=>x!==sport));
  for(const i of chosen)days[i].push(sport);
  return {days,added:[]};
}
// What the coach's plan card shows (type=plan): each week's time and phase
// (planPreview), the sessions and time a week, the training days, and the
// running plan of the same kind (ride/run or gym) that starting it ends.
async function coachPlanPreview(env,ctx,a){
  const template=getTemplate(a.planId);if(!template)return null;
  const [prefs,ctl,plans]=await Promise.all([getWeekPlan(env.DB),currentCtl(env,ctx),syncedPlans(env,localToday()).catch(()=>({}))]);
  const days=a.days||sportDays(planDays(template,prefs).days,template);
  const preview=planPreview(template,{ctl,days,firstDay:a.firstDay||null,startDate:a.startDate,...planTimeOf(prefs)});
  const full=preview.weeks.filter(w=>!w.race&&w.phase!=='recovery'&&w.phase!=='taper'),minutes=(full.length?full:preview.weeks).map(w=>w.minutes);
  const running=template.sport==='gym'?plans.gym:plans.active,current=running&&getTemplate(running.templateId)?planSummary(running,localToday()):null;
  return {weeks:preview.weeks.map(w=>({week:w.week,phase:w.phase,minutes:w.minutes,race:w.race})),days:template.sport==='gym'?[]:days,sessions:Math.max(...preview.weeks.map(w=>w.sessions)),minutes:[Math.min(...minutes),Math.max(...minutes)],endDate:preview.endDate,
    ...(current?{replaces:{name:current.name,week:current.week,weeksCount:current.weeksCount,started:current.started}}:{})};
}
// A race plan's race: a running race's estimate now (from the threshold pace)
// and the goal time, how bold it is; a cycling race's power and time
// (race-estimate.js). Null for a plan without a race.
function raceInfo(template,km,{thresholds={},weight=null,target=null,estimateStart=null,weeks=null}={}){
  if(!template?.race||!(Number(km)>0))return null;
  if(template.race.tri){const d=triRaceDay(template.race.tri,{thresholdPace:thresholds.runThresholdPace,ftp:Number(thresholds.ftp)||null,weight,swimCss:thresholds.swimCss}),r=TRI_RACES[template.race.tri];// legList: every leg in the race's order; legs: a triathlon's three by sport (older apps).
    return d?{km:Number(template.race.km),kind:template.race.tri,minutes:d.minutes,legList:d.legs.map(x=>({sport:x.sport,...(x.meters?{meters:x.meters}:{km:x.km}),minutes:x.minutes})),
      ...(r.legs?{}:{legs:{swim:{meters:r.swim,minutes:d.swim.minutes},ride:{km:r.ride,minutes:d.ride.minutes},run:{km:r.run,minutes:d.run.minutes}}})}:null;}
  // An open-water race: one swim leg from the CSS, shown like a multisport race.
  if(template.sport==='swim'){const meters=Math.round(Number(km)*1000),minutes=openWaterMinutes(meters,thresholds.swimCss);return {km:Number(km),kind:'swim',minutes,estimated:!(Number(thresholds.swimCss)>0),legList:[{sport:'swim',meters,minutes}]};}
  if(template.sport==='ride'&&template.race.ride){const r=rideRace(template.race.ride,Number(km),{ftp:Number(thresholds.ftp)||null,weight});return r?{km:Number(km),kind:r.kind,minutes:r.minutes,low:r.low,high:r.high,share:r.share,estimated:r.estimated}:null;}
  const estimate=runRaceSeconds(Number(km),thresholds.runThresholdPace),goal=Number(target)>0?Math.round(Number(target)):null;
  return {km:Number(km),estimate,estimateStart:Number(estimateStart)>0?Math.round(Number(estimateStart)):null,target:goal,goalPace:goal?Math.round(goal/Number(km)):null,verdict:goal&&estimate?goalVerdict(goal,estimate,weeks??template.weeks.length):null};
}
// A finished gym plan: the estimated max (Epley, sets up to 12 repetitions)
// of its most trained exercises in its first two weeks (or the eight weeks
// before) against its last three, the sessions done and each week done in %.
async function gymPlanResult(env,today){
  const plan=await finishedPlan(env.DB,today,{gym:true});
  if(!plan)return null;
  const template=getTemplate(plan.templateId),end=shiftDate(plan.endDate,1);
  const [rows,prefs]=await Promise.all([
    env.DB.prepare("SELECT workout_date,exercise,actual_kg,actual_reps FROM strength_sets WHERE user_id=? AND completed=1 AND type='WORK' AND workout_date>=? AND workout_date<?").bind(env.USER_ID,shiftDate(plan.startDate,-56),end).all().then(r=>r.results||[]).catch(()=>[]),
    getWeekPlan(env.DB).catch(()=>({}))
  ]);
  const sets=rows.map(r=>({date:String(r.workout_date||'').slice(0,10),exercise:normalizeExerciseName(r.exercise),kg:Number(r.actual_kg),reps:Number(r.actual_reps)})).filter(r=>r.exercise&&r.date);
  const e1rm=r=>r.kg>0&&r.reps>=1&&r.reps<=12?r.kg*(1+(r.reps===1?0:r.reps/30)):0;
  const inPlan=sets.filter(r=>r.date>=plan.startDate),doneDates=[...new Set(inPlan.map(r=>r.date))];
  const count=new Map();for(const r of inPlan)count.set(r.exercise,(count.get(r.exercise)||0)+1);
  const best=(name,from,to)=>Math.max(0,...sets.filter(r=>r.exercise===name&&r.date>=from&&r.date<to).map(e1rm));
  const lifts=[...count].sort((a,b)=>b[1]-a[1]).map(([name])=>{
    const early=best(name,plan.startDate,shiftDate(plan.startDate,14))||best(name,shiftDate(plan.startDate,-56),plan.startDate),late=best(name,shiftDate(end,-21),end);
    return early&&late?{exercise:name,before:Math.round(early*2)/2,after:Math.round(late*2)/2}:null;
  }).filter(Boolean).slice(0,3);
  const completion=planCompletion(plan,{days:sportDays(prefs.days,'gym'),doneDates,today:shiftDate(end,1)});
  const next=planTemplates().filter(t=>t.sport==='gym'&&t.id!==template.id).slice(0,2).map(t=>({id:t.id,name:t.name,goal:t.goal}));
  return {id:plan.id,templateId:template.id,name:template.name,sport:'gym',startDate:plan.firstDay||plan.startDate,endDate:plan.endDate,ftpStart:null,ftpEnd:null,ctlStart:null,ctlEnd:null,sessionsDone:doneDates.length,sessionsPlanned:template.weeks.reduce((a,w)=>a+(w.gym?.sessions||0),0),minutesDone:0,minutesPlanned:null,completion,weeks:templateSummary(template).weeks,next,lifts};
}
// A finished ride or run plan: FTP and fitness at the start and now, the
// sessions and time done against the estimate, each week done in %.
async function planResult(env,ctx,today){
  const plan=await finishedPlan(env.DB,today);
  if(!plan)return null;
  const template=getTemplate(plan.templateId),end=shiftDate(plan.endDate,1);
  const [thresholds,ctl,doneDates,minutes,prefs]=await Promise.all([cached(env,ctx,'thresholds',()=>athleteThresholds(env)).catch(()=>({})),currentCtl(env,ctx),planSportDates(env,plan,plan.startDate,end).catch(()=>[]),planSportMinutes(env,plan,plan.startDate,end).catch(()=>0),getWeekPlan(env.DB).catch(()=>({}))]);
  const completion=planCompletion(plan,{days:sportDays(prefs.days,plan),doneDates,today:shiftDate(end,1)});
  const next=planTemplates().filter(t=>t.sport===plan.sport&&t.id!==template.id&&!t.race).slice(0,2).map(t=>({id:t.id,name:t.name,goal:t.goal}));
  return {id:plan.id,templateId:template.id,name:template.name,sport:plan.sport,startDate:plan.firstDay||plan.startDate,endDate:plan.endDate,ftpStart:plan.sport==='swim'?null:plan.start?.ftp??null,ftpEnd:plan.sport==='swim'?null:Number(thresholds.ftp)||null,...(plan.sport==='swim'&&plan.start?.css&&Number(thresholds.swimCss)>0?{cssStart:plan.start.css,cssEnd:Math.round(Number(thresholds.swimCss))}:{}),ctlStart:plan.start?.ctl??null,ctlEnd:ctl,sessionsDone:doneDates.length,sessionsPlanned:plan.start?.sessions??null,minutesDone:Math.round(minutes),minutesPlanned:plan.start?.minutes??null,completion,weeks:templateSummary(template,template.choose?planSports(plan):null).weeks,next};
}
// Hard leg sets of the two days before a date (week-planner.js hardLegSets), a read of those days' sets.
const recentLegSets=(db,date)=>db.prepare("SELECT exercise,rpe,note FROM strength_sets WHERE user_id=? AND workout_date>=? AND workout_date<? AND completed=1 AND type='WORK'").bind(db.userId,shiftDate(date,-2),date).all().then(r=>hardLegSets(r.results)).catch(()=>0);
// A yellow or red morning, or heavy legs from the gym: the plan offers to ease today's hard session
// (training-plans.js planEase) and changes nothing by itself. Checked once a
// day; the offer is kept with the plan until it is answered or the day ends.
// Returns it for Today's card, or null.
async function planEaseCheck(env,ctx,date,readiness,legSets=0){
  const targets=await computeWeekTargets(env,ctx,mondayOfDate(date)).catch(()=>null),plan=(await syncedPlans(env,date).catch(()=>({}))).active;
  if(!plan||plan.easeChecked===date||plan.pauseFrom||plan.proposal)return null;
  const done=await planSportDates(env,plan,date,shiftDate(date,1)).catch(()=>[]),hrv=readiness?.components?.hrv;
  const ease=!done.length&&targets?planEase(plan,targets,date,readiness?.zone,{hrv:hrv?.value,low:hrv?.low,high:hrv?.high,sleep:readiness?.night?.durationMin,legSets}):null;
  await savePlanState(env.DB,{...plan,ease,easeChecked:date});
  return ease?{...proposalView(ease,plan,date),raw:ease}:null;
}
// What the active plan asks the athlete about now (training-plans.js): an
// answer pending (back from a break, last week's key sessions missed) or a key
// session of this week missed on a past day. In words, for Today's card.
// `week` (Today) gets the plan's sessions still ahead this week as `left`,
// from the same reads, when the plan had no answer pending.
async function planProposal(env,ctx,week=null){
  const today=localToday(),monday=mondayOfDate(today);
  const pf=await planForWeek(env,ctx,monday).catch(()=>null);
  const plan=pf?.plan??await syncedPlans(env,today).then(p=>p.active).catch(()=>null);
  if(!plan||plan.pauseFrom)return null;
  // An answer pending, then a missed session, then today's offer to ease the day (planEaseCheck),
  // the same order as Today's card; the offer is gone once the athlete changed today by hand.
  let proposal=plan.proposal;
  if(!proposal&&pf?.plan){
    const targets=await computeWeekTargets(env,ctx,monday).catch(()=>null);
    // One read to tomorrow: the past days for a missed session, today for what is left.
    const done=await planSportDates(env,plan,monday,shiftDate(today,1)).catch(()=>null);
    proposal=missedSession(targets,plan,monday,today,(done||[]).filter(d=>d<today));
    if(week&&done)week.left=planSessionsLeft(targets,plan,today,done);
  }
  if(!proposal&&plan.ease?.date===today&&!plan.edits?.[today])proposal=plan.ease;
  return proposal?{...proposalView(proposal,plan,today),raw:proposal}:null;
}

// Everything the coaches look at for one day: the day, fitness, three weeks
// around it, gym history, sleep and Google Health.
// Cached for a few minutes per user and day; any change the user makes resets it.
// What the coach's screen texts get beside the screen's own data
// (screen-texts.js): the long-term facts (trend-facts.js) for Today and
// Training, and for Training the recovery model's readiness of today, as the
// day review gets it (A2). Readiness is computed here and only here, so a
// shared readiness function can replace dayReadiness in one line.
async function coachTextExtras(env,ctx,internalAuth,screen){
  if(screen!=='today'&&screen!=='training')return {};
  const date=localToday(),from=shiftDate(date,-14);
  const internal=path=>handleDashboardApi(new Request('https://internal'+path),env,ctx,new URL('https://internal'+path));
  // The coach's topic of the moment (today-topic.js): the last 4 days' food and topics, read beside the rest.
  const historyRead=screen==='today'?topicHistory(env.DB,env.USER_ID,date,{entryTime,mealOf}).catch(()=>null):null;
  const [fitness,health,sleep,profile,checkin]=await Promise.all([
    cached(env,ctx,'fitness:90',()=>internal('/app/api/fitness?days=90').then(r=>r.json()).catch(()=>({}))).catch(()=>({})),
    googleHealthFor(env,ctx,date).catch(()=>({})),
    app.fetch(new Request('https://internal/health/sleep?start='+from+'&end='+shiftDate(date,1),{headers:internalAuth}),env,ctx).then(r=>r.ok?r.json():{}).catch(()=>({})).then(d=>intervalsSleep(env,ctx,d,from,shiftDate(date,1))).catch(()=>({})),
    dashboardProfile(env).catch(()=>null),
    readinessCheckin(env.DB,date).catch(()=>null)
  ]);
  const sessions=sleep?.sessions||[];
  const coachTrends=trendFacts({date,wellness:health?.wellness,intervals:fitness?.wellness,sessions,age:profile?.age??null,sleepGoal:profile?.sleepGoal??null});
  const readiness=dayReadiness({date,fitness,health:{...health,sleep:sessions},profile,checkin});
  // Today has its own readiness on screen; the coach adds why (parts) and the athlete's status.
  // Sick, injured or on a break holds the text back on Trénink too (screen-texts.js holdBack).
  // Training's coach keeps to the day's decision Today made (day-decision.js).
  const [state,day]=await Promise.all([getAthleteState(env.DB).catch(()=>null),screen==='training'?readDayDecision(env.DB,env.USER_ID,date).catch(()=>null):null]);
  // The cycle only as the coach may know it: null unless "Kouč ví o cyklu" is on (cycle-model.js cycleForCoach).
  const coachCycle=profile?.cycle?cycleForCoach({...profile.cycle,date}):null;
  if(screen==='today'){
    // The topic's food and topic history (read above), the diet and the main race.
    const history=await historyRead;
    const race=eventPlan(athleteFocus(profile||{},date).event||null,date);
    return {...(coachTrends?{coachTrends}:{}),...(readiness?{readinessDetail:readiness}:{}),athleteState:state?.status||null,coachCycle,
      ...(history?{coachFoodDays:history.foodDays,coachTopicDays:history.topicDays}:{}),coachDiet:profile?dietSummary(profile):null,...(race?.date?{coachRace:{name:race.name||null,daysLeft:race.daysLeft??null,phase:race.phase||null}}:{})};
  }
  return {...(coachTrends?{coachTrends}:{}),...(readiness?{readiness}:{}),athleteState:state?.status||null,coachCycle,...(day?{day}:{})};
}
// performance: the runs' and rides' trends, curves and laps (Intervals.icu
// sport settings, power and pace curves, up to six activities' laps). Only the
// coach's chat and the AI week plan read them; Today's coach cards (pick,
// revision, check-in, week check) never did, yet each waited for those
// Intervals.icu reads one after another (2026-11-02: up to 4 waits in a row).
// Aktivita dne without its workouts: the coach of the day for a ride and a run
// (and a swim for a swimmer), the week's targets, what was done and declined,
// ranked (coach-pick.js rankOptions). A part that failed marks it degraded, so
// it is not kept (api-cache.js) and the next request reads again.
async function pickBase(env,ctx,internalAuth,date,athleteRead,hour=null,call=null){
  let degraded=athleteRead===undefined;const soft=fallback=>()=>{degraded=true;return fallback;};
  const athlete=athleteRead??null;
  // Everything that does not need the coach's inputs starts with them: the
  // week's targets once its preferences are read, the athlete, the recent
  // picks, the gym plan and the day's place (one wait instead of five).
  const weekLoading=Promise.all([getWeekPlan(env.DB,date).catch(soft(null)),planForWeek(env,ctx,mondayOfDate(date)).catch(soft(null))])
    .then(async([prefs,plan])=>({prefs,plan,targets:prefs?await computeWeekTargets(env,ctx,mondayOfDate(date),prefs).catch(soft(null)):null}));
  const around=Promise.all([loadProfiles(env.DB,env.USER_ID).catch(soft({})),recentKinds(env.DB,env.USER_ID,date),pickState(env.DB,env.USER_ID,date),readGymPlan(env.DB,date).catch(soft(null)),lessKinds(env.DB,env.USER_ID).catch(soft([])),todayPlace(env,ctx,date)]);
  around.catch(()=>{});
  const risking=saunaRisks(env.DB,date).catch(soft({})),signing=hour!=null?bedtimeSigns(env.DB,date).catch(soft(null)):null;
  const [inputs,week]=await Promise.all([loadCoachInputs(env,ctx,internalAuth,date),weekLoading]);
  const [[ride,run],[profiles,recent,state,gym,less,place]]=await Promise.all([Promise.all([defaultDayCoach(env,{...inputs,athleteState:athlete},date,'ride',week),defaultDayCoach(env,{...inputs,athleteState:athlete},date,'run',week)]),around]);
  if(recent.failed||place.late)degraded=true;
  // The swim coach only for a swimmer: swimming as the main sport or a swim
  // in the last 60 days (one small capabilities read more, nobody else pays it).
  const eff=profiles?.effective||{},allowed=Array.isArray(eff.sports)?eff.sports:null,mains=mainKindsOf(eff);
  const swims=(['swimming','triathlon'].includes(eff.mainSport)||mains.includes('swim')||(recent.sports||[]).includes('swim'))&&(!allowed||allowed.includes('swim'));
  const swim=swims?await defaultDayCoach(env,{...inputs,athleteState:athlete},date,'swim',week).catch(soft(null)):null;
  const planned=[...(swim?.constraints?.plannedToday&&activityKindOf(swim.constraints.plannedToday.type||swim.constraints.plannedToday.name)==='swim'?['swim']:[]),...(ride.constraints?.plannedToday&&activityKindOf(ride.constraints.plannedToday.type||ride.constraints.plannedToday.name)==='ride'?['ride']:[]),...(run.constraints?.plannedToday&&activityKindOf(run.constraints.plannedToday.type||run.constraints.plannedToday.name)==='run'?['run']:[]),...((gym?.values||[]).length>7?['gym']:[])];
  // Nemoc, Zranění or Pauza leaves only rest; a warning sign of the night,
  // alcohol, Nemoc or an injury in the journal drops the sauna (coach-pick.js saunaSigns).
  const risks=await risking;
  const noSauna=saunaSigns(readinessFor({date,google:inputs.health?.wellness||[],intervals:inputs.fitness?.wellness||[],sessions:inputs.health?.sleep||[],profile:inputs.profile}))||!!risks.alcohol||!!risks.injury||!!risks.sick;
  // Tonight's bedtime as Today shows it, for the late card (only from 17:00 to 4:00: hour); false before a night shift.
  const signs=await signing;
  const bedtime=hour!=null?(()=>{try{const t=buildToday({date,hour,nightSigns:signs,daily:inputs.daily,health:inputs.health,fitness:inputs.fitness,sleep:{sessions:inputs.health?.sleep||[]},profile:eff,checkin:inputs.checkin}).tonight;return t?.nightShift?false:t?.bedtime||null;}catch{return null;}})():null;
  const day=rankOptions({ride,run,swim,mainSport:eff.mainSport||'general',mains,allowed,sports:recent.sports,today:recent.today,declines:state.declines,less,planned,done:recent.done,athleteStatus:athlete?.status||'active',noSauna,paused:pausedSports(athlete),gymRows:gym?.values||[],...(call||{})});
  return {day,planned,less,chosen:state.chosen,gym,forecast:place.forecast??null,bedtime,today:recent.today,done:recent.done,...(degraded?{degraded:true}:{})};
}
// A short fingerprint of a text for a cache key (FNV-1a).
function textHash(text){let h=0x811c9dc5;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,0x01000193);}return (h>>>0).toString(36);}
function loadCoachInputs(env,ctx,internalAuth,date,{performance=false}={}){
  // The week's change comes with the request (food-week-change.js), so it is never in the cache.
  const inputs=cached(env,ctx,'coach-inputs:'+date,()=>loadCoachInputsFresh(env,ctx,internalAuth,date)).then(loaded=>loaded?.daily?{...loaded,daily:withWeekChange(loaded.daily,date)}:loaded);
  if(!performance)return inputs;
  return Promise.all([inputs,cached(env,ctx,'coach-performance:'+date,()=>coachPerformance(env,ctx,date)).catch(()=>null)]).then(([loaded,perf])=>({...loaded,performance:perf}));
}
// Runs and rides for the coach: six weeks of trends, the Intervals.icu curves
// and the laps of the last two weeks (performance-trends.js).
async function coachPerformance(env,ctx,date){
  const loaded=await loadThresholdSessions(env,ctx,date).catch(()=>null);
  const [curves,intervals]=await Promise.all([
    cached(env,ctx,'curves:'+date,()=>intervalsCurves(env,intervalsAuthorization(env.INTERVALS_API_KEY))).catch(()=>null),
    env.INTERVALS_API_KEY&&loaded?cached(env,ctx,'laps:'+date,()=>recentIntervals(loaded.sessions,date,id=>rideIntervals(env,id))).catch(()=>null):null
  ]);
  const trends=loaded?performanceTrends(loaded.sessions,loaded.athlete,date):null;
  const out={...(trends||{}),...(curves?{curves}:{}),...(intervals?{intervals}:{})};
  return Object.keys(out).length?out:null;
}
// Settings → Goals, "How your week is split": the split from the year (already
// in the suggestions), the levels chosen by hand (one row) and the usual week.
// The open-water choice of a swimmer or triathlete (Zóny → Plavání); one row, only for them.
// The athlete's open-water setting: for a swimmer or triathlete, or while a
// plan with swimming runs (the open-water race, an aquabike).
async function swimOpenWater(env,focus,plan=null){
  if(!['swimming','triathlon'].includes(focus?.sport)&&!(plan&&planSports(plan).includes('swim')))return null;
  if(focus?.cannotSwim100m)return 'off';
  return (await getTrainingProfile(env.DB).catch(()=>({})))?.openWater||'off';
}
async function profileTriathlonSplit(env,profile,history){
  if(!history?.sports)return null;
  const setup=await env.DB.prepare('SELECT training_json FROM user_setup WHERE user_id=?').bind(env.USER_ID).first().catch(()=>null);
  let levels={};try{levels=JSON.parse(setup?.training_json||'{}').experienceBySport||{};}catch{}
  const sessions=Math.max(6,Math.min(10,Math.round((history.recentCount||0)/4))),hours=Number(profile?.weeklyHours)||null;
  return triathlonSplit({year:history.sports,levels,sessions,minutes:hours?hours*60:history.weeklyMinutes||null});
}
// Parts of the coach's inputs that the push reads too (loadPushInputs), made one way for both.
// The weeks, each cached and shared by every day of the week. Side by side:
// their reads share database trips (d1-batch.js), and the trip, not the SQL,
// is what costs (2026-11-14: 9.9 s waiting for the account's database with
// 13 ms of SQL); one week after another was some 4 trips per week in a row.
function coachWeeks(env,ctx,weeks){
  const internal=path=>handleDashboardApi(new Request('https://internal'+path),env,ctx,new URL('https://internal'+path));
  return Promise.all(weeks.map(w=>cached(env,ctx,'week-lite:'+w,()=>internal('/app/api/week?lite=1&start='+w).then(r=>r.json().catch(()=>({}))))));
}
// The Sunday summary's nights: its week and the four weeks before (coach-week-summary.js).
const USUAL_SLEEP_SPAN=35;
// The same 30 nights as Today: one readiness (readiness.js) needs the same inputs.
function coachSleep(env,ctx,internalAuth,date,days=30){
  return app.fetch(new Request('https://internal/health/sleep?start='+shiftDate(date,-days)+'&end='+shiftDate(date,1),{headers:internalAuth}),env,ctx).then(r=>r.json()).catch(()=>({})).then(d=>intervalsSleep(env,ctx,d,shiftDate(date,-days),shiftDate(date,1)));
}
// 30 days, 90 days and a year for a chat question about a longer stretch
// (coach-history.js), kept for the day like the other inputs (a sync bumps the
// cache version). Reads: a year of nights (one row a night and source), HRV and
// resting HR (one row a day and source each), steps from the hourly summary
// and the weigh-ins; fitness through /app/api/fitness (Intervals.icu or the
// watch's workouts). { facts, sleepYear }: the nights reach a month further, for
// the last 30 against the same dates a year ago (coach-answer-cards.js).
function coachHistory(env,ctx,internalAuth,date){
  return cached(env,ctx,'coach-history-2:'+date,async()=>{
    const internal=path=>handleDashboardApi(new Request('https://internal'+path),env,ctx,new URL('https://internal'+path)).then(r=>r.json()).catch(()=>({}));
    // Only HRV and resting HR merge in the Intervals.icu rows: the rest starts without waiting for them.
    const fitnessLoading=cached(env,ctx,'fitness:366',()=>internal('/app/api/fitness?days=366')).catch(()=>({}));
    const series=(metric,intervals=[])=>seriesRows(env.DB,env.USER_ID,{metric,range:'1y',date,intervals}).catch(()=>[]);
    const merged=metric=>fitnessLoading.then(f=>series(metric,f?.source==='aurin'?[]:f?.wellness||[]));
    const [fitness,sleep,hrv,restingHR,steps,stored]=await Promise.all([fitnessLoading,coachSleep(env,ctx,internalAuth,date,COMPARE_DAYS),merged('hrv'),merged('restingHR'),series('steps'),storedWeights(env.DB,env.USER_ID,shiftDate(date,-365)).catch(()=>null)]);
    const wellness=[...hrv.map(r=>({id:r.id,hrv:r.hrv})),...restingHR.map(r=>({id:r.id,restingHR:r.restingHR})),...steps.map(r=>({id:r.id,steps:r.steps}))];
    const weights={...(stored?.intervals||{}),...(stored?.google||{}),...(stored?.manual||{})};
    const sessions=sleep?.sessions||[];
    return {facts:historyFacts({date,sessions,wellness,fitness:fitness?.wellness||[],weights}),sleepYear:sleepYearCard({date,sessions})};
  });
}
// `training`: trainingSetup(env.DB) already started alongside the other reads (loadCoachInputsFresh).
async function coachProfile(env,profile,training=null){
  return profile?{sex:profile.sex,age:profile.age,height:profile.height,sleepGoal:profile.sleepGoal,cycle:profile.cycle||null,...(profile.readinessLocks?{readinessLocks:profile.readinessLocks}:{}),training:await (training||trainingSetup(env.DB))}:null;
}
// What the coach's push looks at (coachPush): this week and the next (only
// today and later are read), fitness, Google Health, the 30 nights and the
// profile, made as loadCoachInputs makes them. The rest of the coach's inputs
// (last week, the day's analysis, gym, drinks, performance trends, journal,
// tests) the push never reads; loading them all made each check some 450
// queries (2026-10-31).
async function loadPushInputs(env,ctx,internalAuth,date){
  const start=mondayOfDate(date);
  const internal=path=>handleDashboardApi(new Request('https://internal'+path),env,ctx,new URL('https://internal'+path));
  const json=r=>r.json().catch(()=>({}));
  const weeksLoading=coachWeeks(env,ctx,[start,shiftDate(start,7)]);
  weeksLoading.catch(()=>{});
  // Fitness and the nights through JSON as there, so the values are the same to the last one.
  const [fitness,sleep,health,profile]=await Promise.all([
    cached(env,ctx,'fitness:90',()=>internal('/app/api/fitness?days=90').then(json)).then(d=>json(Response.json(d))),
    coachSleep(env,ctx,internalAuth,date).then(d=>json(Response.json(d))),
    googleHealthFor(env,ctx,date).catch(()=>({})),
    dashboardProfile(env)
  ]);
  const weekData=await weeksLoading;
  return {date,fitness,health:{...health,sleep:sleep.sessions||[]},week:{status:'ok',days:weekData.flatMap(w=>w.days||[])},profile:await coachProfile(env,profile)};
}
async function loadCoachInputsFresh(env,ctx,internalAuth,date){
  const monday=iso=>shiftDate(iso,-((new Date(iso+'T12:00:00Z').getUTCDay()+6)%7));
  const start=monday(date),weeks=[shiftDate(start,-7),start,shiftDate(start,7)];
  const internal=path=>handleDashboardApi(new Request('https://internal'+path),env,ctx,new URL('https://internal'+path));
  const json=r=>r.json().catch(()=>({}));
  // The three weeks are the heavy part (every day's analysis), cached and
  // shared by every day of that week; the rest loads alongside them. lite: each
  // day's analysis with its food totals and targets, without the full food log
  // and meal recommendations (nothing of the coach read them; 2026-10-31).
  const weeksLoading=coachWeeks(env,ctx,weeks);
  // Drinks of the day, for the coach's food advice (coach-assistant.js nutritionContext).
  // The small reads of the end (the athlete's state, the journal, the next
  // test, the training setup) start here too: each awaited in turn after the
  // rest cost a database trip of its own (morning report 2026-11-14).
  const training=trainingSetup(env.DB);
  const extras=Promise.all([dashboardProfile(env),internal('/app/api/fluids?date='+date).then(json).catch(()=>null),readinessCheckin(env.DB,date).catch(()=>null),
    date===localToday()?loadTrainingDoses(env.DB).catch(()=>null):null,sportReturns(env.DB,env.USER_ID,date).catch(()=>null),
    getAthleteState(env.DB),journalForCoach(env.DB,date).catch(()=>null),getChecks(env.DB).then(c=>upcomingTest(c,date)).catch(()=>null),feelingOf(env.DB,date).catch(()=>null),journalSickReturn(env.DB,date).catch(()=>null),inPlanWeek(env.DB,date).catch(()=>false),planRacesNear(env.DB,date).catch(()=>[])]);
  // Awaited below; a failure before that is not left unhandled.
  weeksLoading.catch(()=>{});extras.catch(()=>{});training.catch(()=>{});
  const [dailyResponse,fitnessResponse,gymResponse,sleepResponse,health]=await Promise.all([
    app.fetch(new Request('https://internal/analysis/daily?date='+date,{headers:internalAuth}),env,ctx),
    cached(env,ctx,'fitness:90',()=>internal('/app/api/fitness?days=90').then(json)).then(d=>Response.json(d)),internal('/app/api/gym?date='+date),
    coachSleep(env,ctx,internalAuth,date).then(d=>Response.json(d)),
    googleHealthFor(env,ctx,date).catch(()=>({}))
  ]);
  const [daily,fitness,gym,sleep,[profile,fluids,checkin,doses,returns,athleteState,journal,nextTest,feeling,sickReturn,inPlan,planRaces],weekData]=await Promise.all([json(dailyResponse),json(fitnessResponse),json(gymResponse),json(sleepResponse),extras,weeksLoading]);
  applyEnergyBudget(daily,profile,health);
  // Regenerace of today, as Today shows it (recovery-time.js).
  const regeneration=doses?withRecoveryTime(buildToday({date,hour:localHour(),health,fitness,sleep,profile:profile||{},checkin}),doses,athleteState?.status).recoveryTime??null:null;
  return {date,daily,fitness,gym,fluids,health:{...health,sleep:sleep.sessions||[]},week:{status:'ok',days:weekData.flatMap(w=>w.days||[])},focus:withPlanRaces(athleteFocus(profile,date),planRaces),profile:await coachProfile(env,profile,training),athleteState,cycle:profile?.cycle?cycleForCoach({...profile.cycle,date}):null,checkin,feeling,recoveryTime:regeneration,returns,journal,upcomingTest:nextTest,sickReturn,inPlan,injuryTrial:injuryTrial(athleteState,returns?.days,date)};
}

// Everything the coach's note looks at for one day: 5 weeks of activities
// (to know the usual routine), form, sleep, the day's food and recent feedback.
async function reflectionData(env,ctx,internalAuth,date,workoutId=null){
  const from=shiftDate(date,-35),to=shiftDate(date,1);
  const activityRows=(await env.DB.prepare(`SELECT start_time,end_time,payload_json FROM health_datapoints
    WHERE user_id=? AND data_type IN ('activity','exercise') AND start_time>=? AND start_time<?
      AND (record_role IS NULL OR record_role!='duplicate') ORDER BY start_time`).bind(env.USER_ID,from,to).all().catch(()=>({results:[]}))).results||[];
  const internal=path=>handleDashboardApi(new Request('https://internal'+path),env,ctx,new URL('https://internal'+path));
  const [fitness,sleep,food,recentFeedback,workout,profile,watch,checkin,gymSets,risks]=await Promise.all([
    internal('/app/api/fitness?days=42').then(r=>r.json()).catch(()=>({})),
    app.fetch(new Request('https://internal/health/sleep?start='+shiftDate(date,-21)+'&end='+to,{headers:internalAuth}),env,ctx).then(r=>r.json()).catch(()=>({})).then(d=>intervalsSleep(env,ctx,d,shiftDate(date,-21),to)),
    env.DB.prepare("SELECT consumed_at,recipe_title,kcal,carbs_g FROM food_logs WHERE user_id=? AND consumed_date=? AND (status IS NULL OR status='eaten') ORDER BY consumed_at").bind(env.USER_ID,date).all().then(r=>r.results||[]).catch(()=>[]),
    recentWorkoutFeedback(env.DB,shiftDate(date,-21)),
    workoutId?getWorkout(env.DB,workoutId).catch(()=>null):null,
    dashboardProfile(env).catch(()=>null),
    // HRV and resting HR from the watch, the check-in and the day's gym sets.
    googleHealthFor(env,ctx,date).catch(()=>({})),
    readinessCheckin(env.DB,date).catch(()=>null),
    env.DB.prepare("SELECT exercise,set_no,actual_kg,actual_reps,rpe FROM strength_sets WHERE user_id=? AND workout_date=? AND type='WORK' AND completed=1 ORDER BY id").bind(env.USER_ID,date).all().then(r=>r.results||[]).catch(()=>[]),
    saunaRisks(env.DB,date).catch(()=>({}))
  ]);
  const wellness=fillWellness(fitness.wellness||[],watch?.wellness||[]);
  const readiness=dayReadiness({date,fitness,health:{...watch,sleep:sleep.sessions||[]},profile,checkin});
  // The coach's recovery tips leave out the sauna when Aktivita dne does (coach-pick.js saunaSigns).
  const saunaOff=saunaSigns(readinessFor({date,google:watch?.wellness,intervals:fitness?.wellness,sessions:sleep.sessions||[],profile,checkin}))||!!risks.alcohol||!!risks.injury||!!risks.sick;
  // The next two days' plan, so the coach knows whether tomorrow is a rest day or a hard session.
  const nextDays=await Promise.all([1,2].map(async k=>{const d=shiftDate(date,k);
    const [daily,gym]=await Promise.all([app.fetch(new Request('https://internal/analysis/daily?date='+d,{headers:internalAuth}),env,ctx).then(r=>r.ok?r.json():{}).catch(()=>({})),readGymPlan(env.DB,d).catch(()=>null)]);
    const planned=(daily.training?.planned||[]).filter(p=>!/nutrition|note/i.test(String(p.category||''))).map(p=>({name:p.name||null,type:p.type||null,minutes:Number(p.durationHours)>0?Math.round(Number(p.durationHours)*60):null,tss:Number(p.tss)>0?Math.round(Number(p.tss)):null}));
    const gymName=gym?.stored?String(gym.values?.[2]?.[3]||'Posilovna'):null;
    if(gymName&&!planned.some(p=>/weight|strength|gym/i.test(String(p.type||''))))planned.push({name:gymName,type:'WeightTraining',minutes:null,tss:null});
    return {date:d,planned,restDay:!planned.length};}));
  // One night per day: the longest session ending that day.
  const nights=new Map();for(const s of sleep.sessions||[]){const d=s.date||String(s.endTime||'').slice(0,10);if(d&&(!nights.has(d)||Number(s.durationMin)>Number(nights.get(d).durationMin)))nights.set(d,{date:d,durationMin:Number(s.durationMin)||null});}
  return {
    workout:workout?{id:workout.id,name:workout.name,system:workout.primary_system,sport:workout.sport,durationMinutes:workout.duration_minutes}:null,
    activities:dedupeActivities(activityRows.map(activityFromRow)),
    wellness,sleep:[...nights.values()],food,recentFeedback,nextDays,focus:athleteFocus(profile,date),athleteState:await getAthleteState(env.DB),
    readiness,saunaOff,gym:gymSets.map(r=>({exercise:normalizeExerciseName(r.exercise),set:Number(r.set_no)||null,kg:r.actual_kg,reps:r.actual_reps,rpe:r.rpe}))
  };
}


async function handleDashboardApi(request, env, ctx, url, session = {}) {
  env={...env,INTERFACE_LANGUAGE:lang()};
  const internalAuth = internalHeaders();
  if(url.pathname==='/app/api/athlete-state'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    try{
      // The memory screen: the lasting memories with their groups, what no longer
      // holds (Past), the notes of the last days (Recent chats) and "Use memory".
      const memoryScreen=async state=>({memories:memoryList(state),pastMemories:pastMemoryList(state),recentChats:await recentNotes(env.DB,{days:coachNoteDays(env)}).catch(()=>[]),memoryOff:Boolean(state.memoryOff),
        // Back from Sick: the "Easing back in" card, its length set here (illness-return.js), no speed choice.
        illnessReturn:illnessReturn(state,localToday())});
      if(request.method==='GET'){const state=await translateMemories(env,env.DB,await getAthleteState(env.DB));return Response.json({status:'ok',state,...await memoryScreen(state)},{headers:{'Cache-Control':'no-store'}});}
      if(request.method!=='POST')return Response.json({message:'Method not allowed'},{status:405});
      if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
      const body=await request.json();
      // memory adds one by hand, edit {from,to} rewrites one, keep says a passing one still holds.
      // group puts a new or edited one into Goals, Training, Health or Life; regroup moves one;
      // toPast keeps a forgotten pain under Past, forgetPast and forgetNote erase; memoryOff is "Use memory".
      const text=v=>typeof v==='string'?v:null;
      const edit=body.edit&&typeof body.edit==='object'?{from:String(body.edit.from??''),to:String(body.edit.to??''),group:text(body.edit.group)}:null;
      const regroup=body.regroup&&typeof body.regroup==='object'?{text:text(body.regroup.text),group:text(body.regroup.group)}:null;
      if(typeof body.forgetNote==='string')await forgetNote(env.DB,body.forgetNote);
      const state=await updateAthleteState(env.DB,{status:body.status,note:body.note,statusUntil:body.statusUntil,forget:body.forget,toPast:body.toPast===true,forgetPast:text(body.forgetPast),dismiss:body.dismiss,memory:text(body.memory),group:text(body.group),edit,regroup,memoryOff:typeof body.memoryOff==='boolean'?body.memoryOff:undefined,keep:text(body.keep),notify:body.notify&&typeof body.notify==='object'?body.notify:null});
      if(body.status!=null)await syncedPlans(env).catch(()=>null);
      // Sick, injured or on a break: the sessions the athlete chose to cancel go too.
      // They are kept in the athlete's state, so the coach knows what to put back.
      let cancelled=0;const gone=[];
      if(state.status!=='active'&&Array.isArray(body.cancel))for(const eventId of body.cancel.slice(0,14))await deletePlannedEvent(env,{eventId}).then(r=>{cancelled++;if(r?.cancelled)gone.push(r.cancelled);}).catch(error=>console.error('Cancel failed',error.message));
      if(gone.length)await updateAthleteState(env.DB,{cancelled:gone}).catch(error=>console.error('Cancelled sessions not kept',error.message));
      return Response.json({status:'ok',state,...await memoryScreen(state),cancelled},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  // The morning check-in on Today (morning-checkin.js): one answer a day.
  if(url.pathname==='/app/api/morning-checkin'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    try{
      if(request.method==='GET'){const d=url.searchParams.get('date'),date=validTrainingDay(d)?d:localToday();return Response.json({status:'ok',date,feeling:await getCheckin(env.DB,date)},{headers:{'Cache-Control':'no-store'}});}
      if(request.method!=='POST')return Response.json({message:'Method not allowed'},{status:405});
      if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
      const body=await request.json().catch(()=>({})),date=validTrainingDay(body.date)&&body.date<=localToday()?body.date:localToday();
      return Response.json({status:'ok',date,feeling:await saveCheckin(env.DB,date,body.feeling??null)},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  // Aktivita dne: "Doporučovat méně" for a kind (coach-pick.js setLess).
  if(url.pathname==='/app/api/coach/pick/less'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{const body=await request.json();return Response.json(await setLess(env.DB,env.USER_ID,String(body.kind||''),body.less!==false));}catch(error){return Response.json({message:error.message},{status:400})}
  }
  // Aktivita dne: today's activity from anything the athlete does (coach-pick.js),
  // every option with its workout ready.
  if(url.pathname==='/app/api/coach/pick'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    const date=localToday();
    if(request.method==='POST'){
      if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
      try{const body=await request.json(),evening=await pickEvening(env.DB,env.USER_ID,date).catch(()=>null);const saved=await savePick(env.DB,env.USER_ID,{date,kind:String(body.kind||''),top:String(body.top||''),evening});if(saved.chosen!=='skip')env.USAGE?.firstStep();return Response.json(saved);}catch(error){return Response.json({message:error.message},{status:400})}
    }
    // "Vrátit" after Odmítnout.
    if(request.method==='DELETE'){
      if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
      try{return Response.json(await undoSkip(env.DB,env.USER_ID,date));}catch(error){return Response.json({message:error.message},{status:400})}
    }
    try{
      // The day's ranked options, kept under the data version like the coach's inputs
      // (api-cache.js): the same data gives the same options, and every change
      // (a sync, a choice, Odmítnout, Doporučovat méně) makes them outdated. The
      // app asks again after Today, a choice and while the AI writes the workout
      // (aiPending, up to four times); those now read the stored workouts only.
      // The athlete's state is read each time and is part of the key: a memory the
      // coach keeps from the chat (a sore knee) changes no data version. So is the
      // evening (Today's bedtime is only built from 17:00 to 4:00).
      // The cache's data version is read with it, and the day's stored workouts
      // alongside the ranking: one database trip each instead of three in a row.
      // The day's decision as Today made it (day-decision.js): the options keep to its cap.
      const [athlete,,decision]=await Promise.all([getAthleteState(env.DB).catch(()=>undefined),cacheVersion(env.DB),readDayDecision(env.DB,env.USER_ID,date).catch(()=>null)]);
      const call=decision?{cap:intensityCap(decision),tiredLegs:Boolean(decision.legsTired)}:null;
      const clock=localNow().slice(11,16),hour=Number(clock.slice(0,2)),late=hour>=17||hour<4;
      const baseLoading=cached(env,ctx,'pick-base:'+date+':'+(late?'late:':'')+textHash(JSON.stringify([athlete??null,call])),()=>pickBase(env,ctx,internalAuth,date,athlete,late?hour:null,call));
      const signing=baseLoading.then(b=>pickSignature(b.day));signing.catch(()=>{});
      const detailsLoading=storedDetails(env.DB,env.USER_ID,date,signing).catch(()=>null);
      const base=await baseLoading;
      const {day,planned,less,gym,forecast,bedtime,today,done}=base,state={chosen:base.chosen};
      // Late in the evening only winding down, past tonight's bedtime (as Today shows it) only bed: by the clock of each ask.
      const evening=eveningPhase(clock,bedtime),ranked=lateOptions(day,evening,{today,done});
      // The ready workouts stay while the options do (pickSignature, of the day's
      // ranking, so the late card keeps them too), and a sync that changes nothing asks the AI nothing.
      const signature=pickSignature(day);
      let details=await detailsLoading;
      // The best ride or run's AI workout (~5 s) is written after the answer:
      // the rules' workout shows at once, marked aiPending, and the AI's takes
      // its place unless the athlete has chosen meanwhile (coach-pick.js claimDetails).
      // Only where the AI may answer (its key, the athlete's AI consent).
      const best=ranked.options.find(o=>o.best===true&&(o.kind==='ride'||o.kind==='run'))?.kind||null;
      const aiKind=best&&ctx?.waitUntil&&env.OPENAI_API_KEY&&(await consentStatus(env).catch(()=>({}))).aiAllowed?best:null;
      // In the ~30 s Cloudflare gives work after the answer (AI_BUDGET_MS). A try
      // without the AI's workout (busy, timed out) stays pending for one more
      // try (aiTries); after it, or once the athlete has chosen, the rules' stays.
      const askAi=base=>ctx.waitUntil(pickDetails(env,ctx,{...ranked,options:ranked.options.filter(o=>o.kind===aiKind)},date,gym,{aiBudgetMs:AI_BUDGET_MS}).then(async ai=>{
        const {aiPending,aiTries,...rest}=base,got=ai[aiKind]?.workout?.ai?ai[aiKind]:null,state=await pickState(env.DB,env.USER_ID,date);
        if(state.chosen)await finishDetails(env.DB,env.USER_ID,date,signature,rest);
        else if(got)await finishDetails(env.DB,env.USER_ID,date,signature,{...rest,[aiKind]:got});
        else if((aiTries||1)>=2)await finishDetails(env.DB,env.USER_ID,date,signature,rest);
      }).catch(error=>console.error('Activity of the day AI',aiKind,error?.message||error)));
      if(!details){
        details=await pickDetails(env,ctx,ranked,date,gym,{ai:!aiKind});
        if(aiKind){details.aiPending=new Date().toISOString();if(await claimDetails(env.DB,env.USER_ID,date,signature,details).catch(()=>false))askAi(details);}
        else await storeDetails(env.DB,env.USER_ID,date,signature,details).catch(()=>{});
      }else if(aiKind&&details.aiPending&&Date.now()-Date.parse(details.aiPending)>AI_RETRY_MS){
        details={...details,aiPending:new Date().toISOString(),aiTries:(details.aiTries||1)+1};
        if(await claimDetails(env.DB,env.USER_ID,date,signature,details).catch(()=>false))askAi(details);
      }
      // Horko (heat-advice.js) at a ride or run outdoors: the workout's place, else the forecast's advice.
      const heatFor=(kind,workout,hard)=>{
        if(!['ride','run'].includes(kind))return null;
        const indoor=workout?.environment?workout.environment==='indoor':environmentFor(date,kind,forecast).environment==='indoor';
        return heatAdvice({sport:kind,weather:forecast,intervals:hard!==false,indoor})?.text||null;
      };
      const options=ranked.options.filter(o=>o.best||!less.includes(o.kind)).map(option=>{
        const d=details[option.kind],o=namedGym(option,d,ranked.lowerTired),heat=heatFor(o.kind,d?.workout,o.hard);if(!d)return heat?{...o,heat}:o;
        // The gym's rows as they are now: the day's saved plan may have been edited since the details were stored.
        const rows=d.gym?.rows||(d.gym?.planned&&(gym?.values||[]).length>7?gym.values:null);
        const detail=d.minutes?d.minutes+' min'+(o.detail.includes(', ')?o.detail.slice(o.detail.indexOf(', ')):''):o.detail;
        return {...o,detail,lines:rows?gymLines(rows):d.lines,...(d.workout?{workout:d.workout}:{}),...(d.gym?{gym:d.gym}:{}),...(heat?{heat}:{})};
      });
      // The late phase is kept with the day's details, so "Dát na dnes" on the late card adds no walk (coach-pick.js savePick).
      if(evening&&details.evening!==evening){details.evening=evening;const marking=markEvening(env.DB,env.USER_ID,date,evening).catch(()=>{});if(ctx?.waitUntil)ctx.waitUntil(marking);else await marking;}
      return Response.json({status:'ok',date,...ranked,options,less,chosen:dayChoice({chosen:state.chosen,planned}),...(details.aiPending?{aiPending:true}:{})},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:500})}
  }
  if(url.pathname==='/app/api/coach/check-in'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    try{
      // Side by side: the state's read shares the inputs' first database trip.
      const date=localToday(),[state,inputs]=await Promise.all([getAthleteState(env.DB),loadCoachInputs(env,ctx,internalAuth,date)]);
      // Night values outside the usual range come first (an easier day, with
      // today's hard ride or run swapped for an easy one), then the general break advice.
      const readinessOn=day=>readinessFor({date:day,google:inputs.health?.wellness||[],intervals:inputs.fitness?.wellness||[],sessions:inputs.health?.sleep||[],profile:inputs.profile});
      const readiness=readinessOn(date),yesterday=readinessOn(shiftDate(date,-1));
      // One verdict a morning (audit 25.1): the verdict read only when a card has something to say.
      // Today's training done: no "an easier day fits today" under "Today's training is done" (Petr 2026-11-24).
      const trained=trainedOut((inputs.week?.days||[]).find(d=>d.date===date));
      const verdict=easierDayCard({date,readiness,yesterday,state,trained})||proactiveAdvice({...inputs,state,readiness})?await todayVerdict(env,ctx,date,state):null;
      // A rest day with the athlete's own session still planned: the offer to take it off the day (restDayOffer).
      // Sick or injured too (the 667 check: a sick athlete kept a 60 min ride and its calories).
      // Read while no swap waits and nothing is eased today; an offer the day no longer backs (the verdict
      // changed, the session is done or gone) is taken back. A failure here never costs the other cards.
      try{
        const mine=state.nudge?.skip&&state.nudge.day===date&&state.nudge.status==='pending';
        if((mine||!(state.nudge?.day===date||(state.nudge?.status==='pending'&&state.nudge.date>=date)))&&!(state.eased?.day===date&&state.eased.status==='eased')){
          // The days the coach's text may call a session off (screen-texts.js holdBack): a red morning, signs of
          // illness, a sick or paused athlete; else the day's verdict.
          const rest=readiness?.zone==='red'||(readiness?.flags||[]).some(f=>/^(respiration|skin_temp|wrist_temp)_elevated$|^checkin_sick$/.test(f))||(state.status||'active')!=='active'||(verdict??await todayVerdict(env,ctx,date,state))==='rest';
          const off=rest?restDayOffer(await upcomingSessions(env,(inputs.week?.days||[]).filter(d=>d.date===date),ALL_SPORTS),date):null;
          if(mine?off?.eventId!==state.nudge.eventId:off){state.nudge=off?{...off,day:date,status:'pending'}:null;await updateAthleteState(env.DB,{nudge:state.nudge});}
        }
      }catch(error){console.error('Rest day offer failed',error.message);}
      let easier=easierDayCard({date,readiness,yesterday,state,verdict,trained});
      if(easier){
        // The swap waits in the athlete's state, so Ulehčit dnešek answers it as the push's Vyměnit does
        // (/app/api/coach/nudge); a swap already offered for today stays. Today's sessions only, read only now.
        if(!(state.nudge?.day===date&&state.nudge.status==='pending')){
          // A session already done is not offered for a swap.
          const hard=hardSession((await upcomingSessions(env,(inputs.week?.days||[]).filter(d=>d.date===date),ALL_SPORTS)).filter(u=>!u.done),[date]);
          if(hard){state.nudge={...easierSwap(hard),title:easier.headline,day:date,status:'pending'};await updateAthleteState(env.DB,{nudge:state.nudge});}
        }
        const offer=state.nudge?.date===date?swapOffer(state,date):null;
        easier=offer?easierDayCard({date,readiness,yesterday,state,offer,verdict,trained}):easier;
      }
      // The push's swap of tomorrow's session stays first until it is answered.
      const swap=swapOffer(state,date);
      // "Is this still true?" about a pain or an illness comes right after the push's swap, so an
      // old knee pain does not wait behind every other card (audit 4.6).
      const advice=(swap&&state.nudge.date!==date?swap:null)||statusCheck(state,date)||memoryCheck(state,date)||easedCard(state,date)||easier||swap||(verdict==='hard'?null:proactiveAdvice({...inputs,state,readiness}));
      return Response.json({status:'ok',state,advice},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:500})}
  }
  // The coach's question after a training gap (coach-gap-checkin.js, AI-7): the
  // redesign app asks when the coach chat opens; the server posts it once per
  // gap as a new chat with the chips All good, Rest, Sick, Injured.
  if(url.pathname==='/app/api/coach/gap-checkin'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const date=localToday(),[state,inputs]=await Promise.all([getAthleteState(env.DB),loadCoachInputs(env,ctx,internalAuth,date)]);
      const readiness=readinessFor({date,google:inputs.health?.wellness||[],intervals:inputs.fitness?.wellness||[],sessions:inputs.health?.sleep||[],profile:inputs.profile});
      const question=gapCheckin({date,weekDays:inputs.week?.days||[],sleep:inputs.health?.sleep||[],wellness:[...(inputs.fitness?.wellness||[]),...(inputs.health?.wellness||[])],hrvLow:readiness?.body?.components?.hrv?.low??null,state});
      return Response.json({status:'ok',question:await postGapCheckin(env.DB,question)},{headers:{'Cache-Control':'no-store'}});
    }catch(error){console.error('Gap check-in failed',error.message);return Response.json({message:error.message},{status:500});}
  }
  // Welcome back (Petr 2026-11-26, one flow): the gap question on the screen
  // the app opens first after a gap, not in a new chat. GET asks nothing of the
  // athlete and saves nothing; POST {answer} saves it once per gap (gapAsked)
  // and gives the coach's sentence and, after "Took a break" of 14 days or
  // more, the easier week (R2). "keep" on that week keeps the plan (elsewhere).
  if(url.pathname==='/app/api/coach/welcome-back'&&(request.method==='GET'||request.method==='POST')){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.method==='POST'&&request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const date=localToday(),[state,inputs]=await Promise.all([getAthleteState(env.DB),loadCoachInputs(env,ctx,internalAuth,date)]);
      const weekDays=inputs.week?.days||[],readiness=readinessFor({date,google:inputs.health?.wellness||[],intervals:inputs.fitness?.wellness||[],sessions:inputs.health?.sleep||[],profile:inputs.profile});
      const question=welcomeBack({date,weekDays,sleep:inputs.health?.sleep||[],wellness:[...(inputs.fitness?.wellness||[]),...(inputs.health?.wellness||[])],hrvLow:readiness?.body?.components?.hrv?.low??null,state})||trialQuestion(injuryTrial(state,inputs.returns?.days,date));
      const weekFor=q=>q&&q.days>=14?easierWeek({date,weekDays,since:q.key}):null;
      if(request.method==='GET')return Response.json({status:'ok',question,week:question?.ended?weekFor(question):null},{headers:{'Cache-Control':'no-store'}});
      const body=await request.json().catch(()=>({}));
      // "keep" comes after the question was answered: the gap it was asked for.
      const asked=body.answer==='keep'&&state.gapAsked?{key:state.gapAsked,days:0}:question;
      const answer=welcomeAnswer(asked,String(body.answer||''));
      if(!answer)return Response.json({status:'ok',question:null},{headers:{'Cache-Control':'no-store'}});
      const {status,...patch}=answer.patch;
      await updateAthleteState(env.DB,{...patch,...(status?{status}:{})});
      if(status)await syncedPlans(env).catch(()=>null);
      return Response.json({status:'ok',coach:answer.coach,week:answer.easierWeek?weekFor(asked):null},{headers:{'Cache-Control':'no-store'}});
    }catch(error){console.error('Welcome back failed',error.message);return Response.json({message:error.message},{status:500});}
  }
  // "Vrátit původní" of the plans the coach eased this morning (easeTodayPlans):
  // the coach's sessions go, the plans come back, in Wahoo and Intervals.icu too.
  if(url.pathname==='/app/api/coach/eased'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const body=await request.json().catch(()=>({})),state=await getAthleteState(env.DB),eased=state.eased,date=localToday();
      if(body.action!=='restore')throw new Error(L('Neplatná volba.', 'Invalid choice.'));
      if(!eased||eased.day!==date||eased.status!=='eased')return Response.json({status:'ok',eased:eased||null},{headers:{'Cache-Control':'no-store'}});
      // Each plan on its own, so a second tap finishes what the first could not.
      let left=0;
      for(const item of eased.items||[]){
        if(item.restored)continue;
        try{
          // The coach's session already done: it stays, and the plan does not come back beside it.
          const coach=item.to?(await localWorkout(env.DB,item.to.replace(/^planned:/,'')).catch(()=>null))?.status:null;
          if(coach&&coach!=='scheduled'&&coach!=='deleted'){item.restored=true;continue;}
          if(coach==='scheduled')await deletePlannedEvent(env,{eventId:item.to});
          if((await localWorkout(env.DB,item.from))?.status==='deleted')await restoreLocalWorkout(env,item.from,item.link?{...item.link,scheduled_date:item.link.scheduled_date||date}:null);
          item.restored=true;
        }catch(error){left++;console.error('Plan not restored',item.from,error.message);}
      }
      const next={...eased,status:left?'eased':'restored'};
      if(left){await updateAthleteState(env.DB,{eased:next});await bumpCacheVersion(env.DB);throw new Error(L('Část plánu se nepodařilo vrátit, zkus to za chvíli.','Part of the plan could not be restored, try again in a moment.'));}
      await updateAthleteState(env.DB,{eased:next});await bumpCacheVersion(env.DB);
      return Response.json({status:'ok',eased:next},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  // "Ráno ses cítil unavený. Pořád unavený?" (coach-push.js tiredCheck): Better
  // now clears the morning's tired, Go lighter puts an easy endurance session of
  // two thirds the length in place of today's rides, runs and swims (the gym
  // has no lighter version yet), with "Undo" (/app/api/coach/eased); Keep plan
  // only remembers the answer. Once a day.
  if(url.pathname==='/app/api/coach/tired'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const body=await request.json().catch(()=>({})),date=localToday(),state=await getAthleteState(env.DB);
      if(!TIRED_ANSWERS.includes(body.answer))throw new Error(L('Neplatná volba.', 'Invalid choice.'));
      if(state.tired?.day===date)return Response.json({status:'ok',tired:state.tired},{headers:{'Cache-Control':'no-store'}});
      if(body.answer==='lighter'&&!(state.eased?.day===date&&state.eased.status==='eased')){
        assertTrainingAllowed(state);
        const eased=await easePlansOn(env,ctx,date,async(id,planned,event)=>{
          const sport=eventSport(event);if(!['ride','run','swim'].includes(sport))return null;
          const from=Number(planned.workout.duration_minutes)||60,minutes=Math.max(MIN_MINUTES[sport],Math.round(from*2/3/5)*5);
          const g=await generateReplacement(env,ctx,{date,sport,environment:planned.workout.environment||'auto',minutes,kind:'endurance'});
          return g?{workout:{id:g.workoutId,name:g.name,duration_minutes:g.minutes},from:{name:planned.workout.name||null,minutes:Math.round(from)},why:null}:null;
        },'tired');
        if(!eased.length)throw new Error(L('Dnešní trénink teď zlehčit neumím. Uber během něj podle pocitu.', "I can't make today's session lighter here. Ease off during it as you feel."));
      }
      if(body.answer==='better')await saveCheckin(env.DB,date,'normal').catch(()=>null);
      const tired={day:date,answer:body.answer};
      await updateAthleteState(env.DB,{tired});
      await bumpCacheVersion(env.DB);
      return Response.json({status:'ok',tired},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  // "How did it feel?" after a session back from Sick (illness-return.js):
  // Felt fine goes on, Felt hard repeats the step, Symptoms came back goes a
  // step back, the second time the plan pauses (Sick again). Once a day.
  if(url.pathname==='/app/api/coach/return'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const body=await request.json().catch(()=>({})),date=localToday(),state=await getAthleteState(env.DB);
      if(!RETURN_ANSWERS.includes(body.answer))throw new Error(L('Neplatná volba.', 'Invalid choice.'));
      const given=(state.returnFeel||[]).find(a=>a?.date===date);
      if(given)return Response.json({status:'ok',answer:given},{headers:{'Cache-Control':'no-store'}});
      const answer=returnAnswer(state,date,body.answer);
      if(!answer)throw new Error(L('Návrat po nemoci už skončil.', 'The return after illness is over.'));
      await updateAthleteState(env.DB,{returnFeel:[...(state.returnFeel||[]).filter(a=>a?.date>=shiftDate(date,-30)),answer]});
      if(answer.paused)await updateAthleteState(env.DB,{status:'sick',note:state.note||''});
      await bumpCacheVersion(env.DB);
      return Response.json({status:'ok',answer,...(answer.paused?{message:L('Potíže se vrátily podruhé, plán je pozastavený. Než začneš znovu trénovat, poraď se s lékařem.','Symptoms came back twice, so your plan is paused. See a doctor before you train again.')}:{})},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  // The coach's push "… vyměním za lehkou jízdu 60 min?" (coach-push.js):
  // "Vyměnit" puts an easy session in place of the hard one, "Nechat" keeps it.
  if(url.pathname==='/app/api/coach/nudge'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const body=await request.json().catch(()=>({})),state=await getAthleteState(env.DB),nudge=state.nudge;
      if(!['swap','keep'].includes(body.decision))throw new Error(L('Neplatná volba.', 'Invalid choice.'));
      if(!nudge||nudge.day!==body.date||nudge.status!=='pending'||nudge.date<localToday())return Response.json({status:'ok',nudge:nudge||null},{headers:{'Cache-Control':'no-store'}});
      if(body.decision==='keep'){const next={...nudge,status:'kept'};await updateAthleteState(env.DB,{nudge:next});return Response.json({status:'ok',nudge:next},{headers:{'Cache-Control':'no-store'}});}
      // A rest day's offer: the session goes off the day, with "Vrátit původní" (/app/api/coach/eased) to put it back.
      if(nudge.skip){
        const id=String(nudge.eventId).replace(/^planned:/,'');
        const event=await env.DB.prepare("SELECT start_time FROM health_datapoints WHERE user_id=? AND source_family='local' AND data_type='planned-workout' AND external_id=?").bind(env.USER_ID,'planned:'+id).first().catch(()=>null);
        // Moved to another day or gone since the offer: nothing is taken off.
        if(String(event?.start_time||'').slice(0,10)!==nudge.date||(await localWorkout(env.DB,id).catch(()=>null))?.status!=='scheduled'){await updateAthleteState(env.DB,{nudge:null});throw new Error(L('Ten trénink už v plánu není.', 'That session is no longer in the plan.'));}
        const link=await env.DB.prepare('SELECT sport,workout_id,family,scheduled_date,environment,intervals_external_id FROM workout_schedule_links WHERE user_id=? AND intervals_event_id=? ORDER BY id DESC LIMIT 1').bind(env.USER_ID,id).first().catch(()=>null);
                // Saved before the plan goes, so a stop on the way still leaves the way back.
        await updateAthleteState(env.DB,{eased:{day:nudge.day,status:'eased',source:'skip',items:[{from:id,link:link||null,to:null,fromName:nudge.name,fromMinutes:nudge.fromMinutes,toName:REST_DAY(),toMinutes:null,why:null}]}});
        // Not taken off: no card saying it is.
        try{await deletePlannedEvent(env,{eventId:id});}catch(error){await updateAthleteState(env.DB,{eased:state.eased||null});throw error;}
        const next={...nudge,status:'swapped',to:{name:REST_DAY(),minutes:0}};
        await updateAthleteState(env.DB,{nudge:next});await bumpCacheVersion(env.DB);
        return Response.json({status:'ok',nudge:next},{headers:{'Cache-Control':'no-store'}});
      }
      assertTrainingAllowed(state);
      const to=await generateReplacement(env,ctx,nudge);
      if(!to)throw new Error(L('Lehčí trénink se nepodařilo připravit.', 'Could not prepare an easier session.'));
      const scheduled=await replacePlannedSession(env,{...nudge,to});
      if(!scheduled)throw new Error(L('Ten trénink už v plánu není.', 'That session is no longer in the plan.'));
      const next={...nudge,status:'swapped',to:{name:to.name,minutes:to.minutes}};
      await updateAthleteState(env.DB,{nudge:next});
      return Response.json({status:'ok',nudge:next},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  if(url.pathname==='/app/api/coach/week'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const body=await request.json(),start=validTrainingDay(body.start)?mondayOfDate(body.start):mondayOfDate(localToday());
      const today=localToday();
      // Generate replans from the first day the athlete changed (a date) or today (true); the days before keep their workouts.
      const replanFrom=body.replan===true?today:validTrainingDay(body.replan)?(body.replan>today?body.replan:today):null;
      // Generate for the days changed (a list): only they are planned again, and the answer says whether that touches the rest.
      const replanDays=Array.isArray(body.replan)?[...new Set(body.replan.filter(d=>validTrainingDay(d)&&d>=today&&d>=start&&d<=shiftDate(start,6)))].slice(0,7):null;
      const [prefs,state,inputs]=await Promise.all([getWeekPlan(env.DB,start),getAthleteState(env.DB),loadCoachInputs(env,ctx,internalAuth,today)]);
      if(!inputs.week.days.some(d=>d.date===start)){const extra=await handleDashboardApi(new Request('https://internal/app/api/week?start='+start),env,ctx,new URL('https://internal/app/api/week?start='+start));const data=await extra.json();inputs.week.days.push(...(data.days||[]));}
      // The athlete's state now (week-check.js): it eases the week, and a week
      // that starts later by one step less.
      const strain=await weekCheckState(env,inputs,today).then(x=>({...x.strain,level:start>today?Math.max(0,x.strain.level-1):x.strain.level})).catch(()=>null);
      const plan=await planForWeek(env,ctx,start);
      const [weather,history,triathlon,openWater]=await Promise.all([weekForecast(env,ctx,prefs.location,start),planningHistory(env,start<localToday()?start:localToday(),84),inputs.focus?.sport==='triathlon'?triathlonHistory(env):null,swimOpenWater(env,inputs.focus,plan.plan)]),proposal=weekProposal({triathlon,openWater,prefs,state,start,today:localToday(),week:replanDays?withoutPlannedOn(inputs.week,replanDays):replanFrom?withoutPlannedFrom(inputs.week,replanFrom):inputs.week,fitness:inputs.fitness,health:inputs.health,focus:inputs.focus,weather,history,plan,strain});
      // "Vygenerovat tréninky": the week's sessions to prepare. Reviewing the plan is the AI chat's job.
      const affects=replanDays?replanAffects({week:{days:inputs.week.days.filter(d=>d.date>=start&&d.date<=shiftDate(start,6))},items:proposal.items||[],dates:replanDays,today}):null;
      return Response.json({status:'ok',start,proposal,save:true,...(replanFrom||replanDays?{replan:true}:{}),...(replanDays?{affects}:{})},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  // Generate's workouts in place of the days' old ones, all or nothing (week-save.js).
  if(url.pathname==='/app/api/coach/week-save'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const body=await request.json(),state=await getAthleteState(env.DB);
      // A day off only clears the days, which is always allowed.
      if(body.add?.length)assertTrainingAllowed(state);
      await ensureCoachInboxTable(env.DB);
      return Response.json(await saveWeek(env,{add:body.add,remove:body.remove},{today:localToday(),gymDraft:x=>confirmableGym(env,x,state),later:ctx?.waitUntil?p=>ctx.waitUntil(p):null,done:requestIdOf(body)?answer=>keepAnswer(env.DB,url.pathname,requestIdOf(body),answer):null}),{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:409})}
  }
  // "Plán týdne → Navrhne AI" (week-ai.js): the AI lays out the week from the
  // same data as the coach, the rules' proposal and the athlete's note; the
  // rules' proposal stands when the AI is not available.
  // The Sunday summary of the coach chat (coach-week-summary.js, AI-8): numbers
  // from the rules, no AI. The next week's proposal is /app/api/coach/week-ai.
  if(url.pathname==='/app/api/coach/week-summary'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    try{
      const today=localToday(),asked=url.searchParams.get('start'),start=validTrainingDay(asked)?mondayOfDate(asked):summaryWeek(today,mondayOfDate(today));
      if(start>today)throw new Error(L('Ten týden ještě nezačal.', 'That week has not started yet.'));
      const [summary,state]=await Promise.all([weekSummaryFor(env,ctx,internalAuth,start,today),getAthleteState(env.DB).catch(()=>null)]);
      const chosen=state?.weekFocus?.week===shiftDate(start,7)?state.weekFocus.id:null;
      return Response.json({status:'ok',summary:{...summary,...(chosen?{focusChosen:chosen}:{})}},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  // "One focus for next week" on Your week (A2 mockup v2): the athlete's pick of
  // the summary's focusOptions, kept for that week so the coach can remind them.
  // Free, no AI. An empty id clears it.
  if(url.pathname==='/app/api/coach/week-summary/focus'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    const limited=await limitBody(request,SIGNED_IN_BODY_LIMIT);
    if(limited.response)return limited.response;
    try{
      const body=JSON.parse(await limited.request.text()||'{}')||{};
      if(!validTrainingDay(body.start))throw new Error(L('Chybí týden.','Missing week.'));
      const start=mondayOfDate(body.start),today=localToday(),week=shiftDate(start,7);
      if(!body.id){await updateAthleteState(env.DB,{weekFocus:null});return Response.json({status:'ok',focus:null},{headers:{'Cache-Control':'no-store'}});}
      const summary=await weekSummaryFor(env,ctx,internalAuth,start,today);
      const option=(summary.focusOptions||[]).find(o=>o.id===body.id);
      if(!option)return Response.json({message:L('Neznámý fokus.','Unknown focus.')},{status:400});
      const focus={week,until:shiftDate(week,6),id:option.id,text:option.text};
      await updateAthleteState(env.DB,{weekFocus:focus});
      return Response.json({status:'ok',focus},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  // The Sunday message (coach-week-summary.js postWeekSummary): the app asks when
  // the coach chat opens; from Sunday 19:00 (SUMMARY_FROM_HOUR) to Monday's end the server posts
  // the week's summary once as a new chat. No AI, free of weekly allowance.
  if(url.pathname==='/app/api/coach/week-summary'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const today=localToday();
      if(!summaryDue(today,localHour()))return Response.json({status:'ok',posted:null},{headers:{'Cache-Control':'no-store'}});
      // `open`: "Open" on Today's card asks for the week itself, so the chat posted before opens again.
      const open=(await request.json().catch(()=>null))?.open===true;
      const state=await getAthleteState(env.DB),start=summaryWeek(today,mondayOfDate(today));
      if(state.posted?.week?.key===start)return Response.json({status:'ok',posted:await weekPostAgain(env.DB,state.posted.week,open)},{headers:{'Cache-Control':'no-store'}});
      // Once a week even when the chat opens twice at once: the claim is one atomic row (push_log).
      // One left without its chat (a cut request) is free again for `open` after a minute.
      const claimed=await env.DB.prepare("INSERT INTO push_log(user_id,kind,local_date) VALUES(?,'coach-week-post',?) ON CONFLICT(user_id,kind,local_date) "+(open?"DO UPDATE SET sent_at=CURRENT_TIMESTAMP WHERE sent_at<datetime('now','-1 minutes')":'DO NOTHING')).bind(env.DB.userId??env.USER_ID,start).run().then(r=>Boolean(Number(r?.meta?.changes)));
      if(!claimed)return Response.json({status:'ok',posted:null,...(open?{pending:true}:{})},{headers:{'Cache-Control':'no-store'}});
      const working=(async()=>{
        try{
          const summary=await weekSummaryFor(env,ctx,internalAuth,start,today);
          const posted=summary.workouts.done||summary.workouts.planned?await postWeekSummary(env.DB,summary,state):null;
          // Today's card made the proposal already (the route below): it goes under the summary.
          const draft=posted?await weekDraftOf(env.DB,shiftDate(start,7)).catch(()=>null):null;
          if(draft?.status==='draft')await attachWeekDraft(env.DB,draft,posted.chatId,weekDraftWords(draft)).catch(error=>console.error('Week proposal not in the chat',error.message));
          return posted;
        }catch(error){
          // A failed post is tried again at the next opening, not lost for the week (code review #1585).
          await env.DB.prepare("DELETE FROM push_log WHERE user_id=? AND kind='coach-week-post' AND local_date=?").bind(env.DB.userId??env.USER_ID,start).run().catch(()=>{});
          throw error;
        }
      })();
      // Finished also when the athlete closes the chat meanwhile.
      ctx.waitUntil?.(working.catch(()=>null));
      return Response.json({status:'ok',posted:await working},{headers:{'Cache-Control':'no-store'}});
    }catch(error){
      console.error('Week summary message failed',error.message);
      return Response.json({message:error.message},{status:500});
    }
  }
  // From Sunday 19:00 to Monday noon (Pro) the app asks for the proposal for next week, for
  // Today's card and after opening the summary's chat; null = both stay with the summary. Free of allowance, no AI.
  if(url.pathname==='/app/api/coach/week-summary/proposal'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const today=localToday(),none=()=>Response.json({status:'ok',week:null},{headers:{'Cache-Control':'no-store'}});
      const start=summaryWeek(today,mondayOfDate(today));
      if(!proposalCardDue(today,localHour())){
        // The chat opened with a proposal not saved yet: only the athlete's state is read again.
        if((await request.json().catch(()=>null))?.chat)await automaticWeekDraft(env,ctx,internalAuth,shiftDate(start,7),{keptOnly:true});
        return none();
      }
      // Finished also when the app leaves meanwhile (Today closed): the claim is taken for half an hour.
      const working=automaticWeekDraft(env,ctx,internalAuth,shiftDate(start,7));
      ctx.waitUntil?.(working.catch(()=>null));
      let draft=await working;
      // Another request is working it out right now: the app asks again in a moment.
      if(!draft&&await env.DB.prepare("SELECT 1 AS n FROM push_log WHERE user_id=? AND kind='coach-week-draft' AND local_date=? AND sent_at>datetime('now','-1 minutes')").bind(env.DB.userId??env.USER_ID,shiftDate(start,7)).first().catch(()=>null)&&!await weekDraftOf(env.DB,shiftDate(start,7)))return Response.json({status:'ok',week:null,pending:true},{headers:{'Cache-Control':'no-store'}});
      if(!draft)return none();
      if(!draft.chatId){
        // The chat was opened while the proposal was being made: it goes in there now.
        const posted=(await getAthleteState(env.DB)).posted?.week;
        if(posted?.key===start){await attachWeekDraft(env.DB,draft,posted.chatId,weekDraftWords(draft));draft=await readWeekDraft(env.DB,draft.id);}
      }
      // Its chat was deleted: the athlete is done with it.
      if(draft.chatId&&!await ownedChat(env.DB,draft.chatId))return none();
      return Response.json({status:'ok',chatId:draft.chatId||null,week:formatWeekDraftResponse(draft)},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:500})}
  }
  // Sunday Step 2 → Step 3: create a draft proposal for next week (optionally
  // moving a recurring missed weekday in that week only). Nothing is
  // written to Training yet, and no coach message allowance is consumed.
  if(url.pathname==='/app/api/coach/week-summary/next-week'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    const limited=await limitBody(request,SIGNED_IN_BODY_LIMIT);
    if(limited.response)return limited.response;
    try{
      const body=JSON.parse(await limited.request.text()||'{}')||{};
      const chatId=Number(body.chatId);
      await ensureAssistantChats(env.DB);
      const chat=await ownedChat(env.DB,chatId);
      if(!chat)return Response.json({message:L('Chat neexistuje.', 'Chat not found.')},{status:404});
      const today=localToday();
      const baseStart=validTrainingDay(body.weekStart)?mondayOfDate(body.weekStart):summaryWeek(today,mondayOfDate(today));
      const nextStart=shiftDate(baseStart,7);
      const decision=String(body.decision||'next_week');
      // The week's proposal is one: Today's, or this chat's, is used again while nothing was planned since.
      const usable=async()=>{const last=await weekDraftOf(env.DB,nextStart);return last?.status==='draft'&&last.made&&[0,chat.id].includes(last.chatId)&&!addedSince(last.made,await plannedIds(env.DB,nextStart)).length?last:null;};
      let kept=await usable(),proposed=kept;
      // Today's card may have finished its own meanwhile: that one is used.
      if(!kept){proposed=await sundayNextWeekProposal(env,ctx,internalAuth,nextStart);kept=await usable();if(kept)proposed=kept;}
      if(kept?.made.moved&&decision==='keep'&&kept.previousItems)proposed=kept={...kept,items:kept.previousItems,made:{...kept.made,moved:null}};
      // The move is for next week only (Petr 2026-12-10, mockup v2): it changes the
      // draft, never the usual week; the draft shows "moved from" on both days.
      const from=Number(body.swap?.fromWeekday),to=Number(body.swap?.toWeekday);
      const moved=decision==='swap'&&[from,to].every(d=>Number.isInteger(d)&&d>=0&&d<=6)&&from!==to&&!proposed.items.some(x=>x.role==='race'&&[from,to].some(d=>x.date===shiftDate(nextStart,d)));
      // The same move sent twice moves once; a day asked for by name is open again.
      const move=moved?from+'-'+to:null,repeated=moved&&kept?.made.moved===move;
      const draft=repeated?await saveWeekDraft(env.DB,{...kept,chatId:chat.id}):await saveWeekDraft(env.DB,{...(kept?{id:kept.id,blocked:moved?kept.blocked.filter(b=>b.day!==to):kept.blocked}:{}),chatId:chat.id,weekStart:nextStart,status:'draft',planMeta:proposed.planMeta,made:moved?{...proposed.made,moved:move,base:null}:proposed.made,items:moved?swapDates(proposed.items,shiftDate(nextStart,from),shiftDate(nextStart,to)):proposed.items,...(moved?{previousItems:proposed.items}:{})});
      const reply=moved
        ?L('Posunul jsem to v návrhu příštího týdne. Uloží se, až klepneš Uložit.','Moved it in the proposal for next week. Nothing goes to Training until you save it.')
        :decision==='keep'
          ?L('Dobře, původní rozvrh zůstává. Tady je návrh příštího týdne.','Got it, keeping the schedule as is. Here is next week.')
          :L('Tady je návrh příštího týdne.','Here is next week.');
      const userText=typeof body.userText==='string'?body.userText.trim():'';
      const messageId=await appendSundayTurn(env.DB,chat.id,userText||null,reply);
      return Response.json({status:'ok',draftId:draft.id,messageId,reply,week:formatWeekDraftResponse(draft)},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  // Sunday Step 3 → Step 4: modify the draft week via a quick chip or free text
  // (deterministic rules first, proposeWeekAI fallback only if allowed). Free.
  if(url.pathname==='/app/api/coach/week-summary/adjust'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    const limited=await limitBody(request,SIGNED_IN_BODY_LIMIT);
    if(limited.response)return limited.response;
    try{
      const body=JSON.parse(await limited.request.text()||'{}')||{};
      const draft=await readWeekDraft(env.DB,body.draftId);
      if(!draft||(body.chatId!=null&&draft.chatId!==Number(body.chatId)))return Response.json({message:L('Návrh týdne neexistuje.','Week proposal not found.')},{status:404});
      if(draft.status!=='draft')return Response.json({message:L('Tento týden už byl potvrzený nebo vrácený.','This week has already been confirmed or undone.')},{status:400});
      const chip=typeof body.chip==='string'?body.chip.trim():null;
      const cantDays=Array.isArray(body.cantDays)?[...new Set(body.cantDays)].filter(d=>Number.isInteger(d)&&d>=0&&d<=6).sort((a,b)=>a-b):null;
      const text=typeof body.text==='string'?body.text.trim().slice(0,500):null;
      // Written under the proposal in the app's field: anything but "I can't on ..." is for the coach to answer.
      if(body.only==='cannot'&&!(text&&saysCannot(text)))return Response.json({status:'ok',understood:false},{headers:{'Cache-Control':'no-store'}});
      let result=null,userTurn=text;
      const week=await getWeekPlan(env.DB,draft.weekStart).catch(()=>null);
      const busy=(week?.events||[]).flatMap((d,i)=>d?.some(e=>e.kind==='match')?[i]:[]),blocked=draft.blocked;
      // "Lighter week" eases the sessions of the days ruled out too; after any other change those stay out.
      let made=draft.made?{...draft.made,moved:null,base:chip==='lighter'&&draft.made.base?adjustWeekByChip(draft.made.base,chip,{start:draft.weekStart}).items:null}:null;
      // The free time only when the athlete set it: the automatic one knows just the days trained so far.
      const minutes=week&&week.availabilityMode!=='auto'?freeMinutes(week):null;
      if(cantDays){
        // Counted from the week before any day was ruled out, so a day taken back brings its session back.
        const base=draft.made?.base||draft.items;
        result=adjustWeekByDays(base,cantDays,{start:draft.weekStart,today:localToday(),minutes,busy,blocked});
        // Refused (a race, no day left): the week stays as it is now.
        if(!result.blocked)result={...result,items:draft.items};
        else if(draft.made)made={...draft.made,moved:null,base:cantDays.length?base:null};
        userTurn=cantDaysText(cantDays);
      }else if(chip){
        result=adjustWeekByChip(draft.items,chip,{start:draft.weekStart,busy,blocked});
        if(!result)return Response.json({message:L('Neznámá úprava.','Unknown adjustment.')},{status:400});
        const chipLabels={lighter:L('Lehčí týden','Lighter week'),fewer_days:L('Méně dní','Fewer days'),move_long:L('Přesunout dlouhý trénink','Move the long session')};
        userTurn=text||chipLabels[chip]||chip;
      }else if(text){
        result=adjustWeekByTextRules(draft.items,text,{start:draft.weekStart,today:localToday(),minutes,busy,blocked});
        if(!result){
          let aiOut=null;
          try{
            await assertAIAccess(env,'week-plan');
            const today=localToday(),start=draft.weekStart;
            const [prefs,state,inputs]=await Promise.all([getWeekPlan(env.DB,start),getAthleteState(env.DB),loadCoachInputs(env,ctx,internalAuth,today)]);
            const [weather,history]=await Promise.all([weekForecast(env,ctx,prefs.location,start),planningHistory(env,start<today?start:today,84)]);
            const dates=Array.from({length:7},(_,i)=>shiftDate(start,i));
            const weekdayNames=L(['pondělí','úterý','středa','čtvrtek','pátek','sobota','neděle'],['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']);
            const coach=coachContext({...inputs,thresholds:await cached(env,ctx,'thresholds',()=>athleteThresholds(env)).catch(()=>null),now:localNow()});
            delete coach.methodology;delete coach.cyclingCoachV2;
            const facts={start,today:start,correction:blocked.length?`${text}\n(Said earlier about this week, still valid unless changed above: cannot train on ${blocked.map(b=>dates[b.day]+(b.sport?` (${b.sport})`:'')).join(', ')}.)`:text,previousProposal:draft.items.map(x=>({date:x.date,sport:x.sport,minutes:x.minutes,environment:x.environment||'outdoor',kind:KINDS.includes(x.role)?x.role:'endurance'})),weekDays:dates.map((d,i)=>({date:d,weekday:weekdayNames[i]})),availabilityByDate:Object.fromEntries(dates.map(d=>[d,availabilityOn(prefs,d).minutes??null])),existingSessions:[],rulesProposal:draft.items,readiness:{score:null,zone:null,tsb:null},recoveryWeek:false,weather:Object.fromEntries(Object.entries(weather||{}).map(([d,w])=>[d,{max:w.max,rain:w.rain,wind:w.wind}])),trainingPlan:draft.planMeta,coach,preferenceMemory:usedMemories(state).length?usedMemories(state):undefined};
            const paused=pausedSports(state).flatMap(s=>s==='gym'?['gym','strength']:[s]);
            const runCap=weeklyRunCap(history||[],start);
            const r=await proposeWeekAI(env,facts,{prefs,focus:inputs.focus,usedByDate:{},existingSports:{},planDays:[],fixedHard:[],paused,runCap,rideCap:weeklyRideCap(history||[],start,{ctl:inputs.fitness?.wellness?.filter(w=>Number(w.ctl)>0).at(-1)?.ctl,today})});
            aiOut={items:(r.items||[]).map(x=>({date:x.date,sport:x.sport==='strength'?'gym':x.sport,minutes:x.minutes,environment:x.sport==='gym'?null:(x.environment||'outdoor'),role:x.role||x.kind||'endurance',focus:x.sport==='gym'?null:(x.focus||ROLE_FOCUS[x.role]||null),label:ownLabel(x)})),reply:r.summary||L('Upravil jsem týden podle tvého přání.','Updated next week as requested.')};
            // A race has its date: the AI's week goes around it.
            const races=draft.items.filter(x=>x.role==='race');
            if(races.length)aiOut.items=[...races,...aiOut.items.filter(x=>x.role!=='race'&&!races.some(y=>y.date===x.date))].sort((a,b)=>a.date.localeCompare(b.date));
            // A day the AI used on the athlete's new word is open again.
            aiOut.blocked=blocked.filter(b=>!aiOut.items.some(x=>x.date===shiftDate(draft.weekStart,b.day)&&(!b.sport||x.sport===b.sport)));
          }catch{aiOut=null;}
          result=aiOut||{items:draft.items,reply:L('Zkus použít jednu z voleb pod kartou, nebo napiš který trénink a na jaký den přesunout.','Try one of the quick options below the card, or tell me which workout to move to which day.')};
        }
      }else{
        return Response.json({message:L('Chybí úprava týdne.','Missing adjustment.')},{status:400});
      }
      // "I can't on Tuesday" in words too: taking the day back in "Days I can't" brings its session back.
      if(text&&!chip&&!cantDays&&result.blocked&&made&&saysCannot(text))made.base=draft.made.base||draft.items;
      // A change refused (a race that day, no day left) keeps the week to count from.
      const refused=!result.blocked&&!chip&&(cantDays||result.items===draft.items);
      const updated=await saveWeekDraft(env.DB,{...draft,made:refused?draft.made:made,blocked:result.blocked??blocked,items:result.items,previousItems:draft.items});
      const messageId=await appendSundayTurn(env.DB,draft.chatId,userTurn,result.reply);
      return Response.json({status:'ok',draftId:updated.id,messageId,reply:result.reply,week:formatWeekDraftResponse(updated)},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  // Sunday Step 5: explicit confirmation writes the drafted workouts to Training
  // and stores undo backups (coach_week_drafts.backups_json). Free of allowance.
  if(url.pathname==='/app/api/coach/week-summary/confirm'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    const limited=await limitBody(request,SIGNED_IN_BODY_LIMIT);
    if(limited.response)return limited.response;
    // The backups so far and the claimed draft: a failure after the claim still leaves Undo working.
    const backups=[];let claimed=null;
    try{
      const body=JSON.parse(await limited.request.text()||'{}')||{};
      const draft=await readWeekDraft(env.DB,body.draftId);
      if(!draft||(body.chatId!=null&&draft.chatId!==Number(body.chatId)))return Response.json({message:L('Návrh týdne neexistuje.','Week proposal not found.')},{status:404});
      if(draft.status!=='draft')return Response.json({status:'ok',draftId:draft.id,appliedCount:0,week:formatWeekDraftResponse(draft)},{headers:{'Cache-Control':'no-store'}});
      const athlete=await getAthleteState(env.DB);
      assertTrainingAllowed(athlete);
      // What changed since the proposal was made is said once, before anything is replaced:
      // a workout added to the week, or a more tired body (coach-week-proposal.js).
      const news=draft.made?beforeSaving(draft.made,await plannedIds(env.DB,draft.weekStart)):null;
      if(news){
        const updated=await saveWeekDraft(env.DB,{...draft,made:news.made});
        const messageId=await appendSundayTurn(env.DB,draft.chatId,typeof body.userText==='string'?body.userText:null,news.reply);
        return Response.json({status:'ok',draftId:draft.id,messageId,reply:news.reply,appliedCount:0,week:formatWeekDraftResponse(updated)},{headers:{'Cache-Control':'no-store'}});
      }
      // Days gone by and a gym with sets in it stay as they are (openWeekDays).
      const open=await openWeekDays(env.DB,draft,localToday());
      if(!await claimWeekDraft(env.DB,draft.id))return Response.json({status:'ok',draftId:draft.id,appliedCount:0,week:formatWeekDraftResponse(await readWeekDraft(env.DB,draft.id))},{headers:{'Cache-Control':'no-store'}});
      claimed=draft;
      const prefs=await getWeekPlan(env.DB,draft.weekStart).catch(()=>null);
      const needsGym=draft.items.some(x=>x.sport==='gym');
      const [strengthContext,taste]=needsGym?await Promise.all([buildStrengthContext(env,draft.weekStart),exercisePreferences(env.DB).catch(()=>({liked:[],disliked:[]}))]):[null,{liked:[],disliked:[]}];
      const builtGyms=[],easier=[];let appliedCount=0,skipped=0;
      // Back up & clear any Aurin-managed local planned sessions in that week so rest days and moves match 1:1.
      await clearDraftWeek(env,open,backups);
      const items=draft.items.filter(x=>open.dates.includes(x.date)&&!(x.sport==='gym'&&open.started.has(x.date)));
      // The gyms still ahead outside the open days and the ones under way: the ones just cleared are gone, a missed one trained nothing.
      const today=localToday(),keptGyms=(strengthContext?.strength?.plannedSessions||[]).filter(s=>open.started.has(s.date)||!open.dates.includes(s.date)&&s.date>=today);
      const gyms=items.filter(x=>x.sport==='gym'),gymDays=gyms.map(x=>x.date);
      const perWeek=weeklyGymDays(gymDays[0],[],[...gymDays,...open.started,...(strengthContext?.strength?.recentCompletedSets||[]).map(r=>r.workout_date)]);
      // Upper body days (gym_upper) never load the legs: next to them a split needs a leg day for each of its parts, or the days that may load the legs stay full body and keep the week's legs.
      const legDays=gyms.filter(x=>x.role!=='gym_upper').length,splitDays=legDays===gyms.length||legDays>=(splitParts(perWeek)?.length||0)?perWeek:undefined;
      // The old sessions are gone from here on: their backups are stored first, so Undo works even if a write below fails.
      await saveWeekDraft(env.DB,{...draft,status:'confirming',backups});
      for(const item of items){
        try{
        if(item.sport==='gym'){
          if(!strengthContext||strengthContext.status!=='ok'){skipped++;continue;}
          const ctxForDay={...strengthContext,date:item.date,strength:{...strengthContext.strength,plannedSessions:[...keptGyms,...builtGyms]}};
          const plan=generateStrengthPlan(ctxForDay,{durationMinutes:item.minutes||45,weeklyGymDays:splitDays,blockDates:gymDays,...(item.role==='gym_upper'?{focus:'upper',focusSource:'week'}:{}),likedExercises:taste.liked,dislikedExercises:taste.disliked});
          await writeStrengthPlanToDb(env.DB,plan);
          await markGymForMorning(env,plan.date).catch(error=>console.error('Gym morning mark failed',error.message));
          const startTime=prefs?parseTimeWindow(availabilityOn(prefs,item.date).window)?.start||'00:00':'00:00';
          const iv=await writeStrengthPlanToIntervals(env,plan,{durationMinutes:item.minutes||45,startTime}).catch(()=>null);
          builtGyms.push(plannedSessionFromRows(item.date,plan.rows));
          backups.push({date:item.date,gymDate:item.date,newEventId:iv?.eventId?'planned:'+iv.eventId:null});
          appliedCount++;
        }else{
          const own=draftWorkoutId(item);
          const g=own&&await getWorkout(env.DB,own).catch(()=>null)?{workoutId:own}:await generateReplacement(env,ctx,{date:item.date,sport:item.sport,environment:item.environment||(item.sport==='swim'?'auto':'outdoor'),minutes:item.minutes||45,kind:item.role==='quality'?(item.sport==='ride'?'sweet_spot':'threshold'):item.role||'endurance'});
          if(!g?.workoutId){skipped++;continue;}
          if(g.eased)easier.push(item);
          const scheduled=await scheduleWorkoutInIntervals(env,env.DB,{workoutId:g.workoutId,date:item.date,confirm:true,environment:item.environment||(item.sport==='swim'?'auto':'outdoor')});
          const newEventId=scheduled?.eventId||(scheduled?.intervalsEventId?'planned:'+scheduled.intervalsEventId:null);
          backups.push({date:item.date,newEventId});
          appliedCount++;
        }
        }catch(error){console.error('Week proposal write failed',item.date,item.sport,error.message);skipped++;}
      }
      const updated=await saveWeekDraft(env.DB,{...draft,status:'confirmed',backups});
      await bumpCacheVersion(env.DB);
      const reply=skipped
        ?L(`Uloženo, ale ${skipped} z ${items.length} tréninků se nepodařilo zapsat. Klepni na Vrátit, nebo je doplň v Tréninku.`,`Saved, but ${skipped} of ${items.length} sessions could not be written. Tap Undo, or add them in Training.`)
        :L('Hotovo. Týden máš zapsaný v Tréninku.','Set. Your week is in Training.')+easierText(easier);
      const userText=typeof body.userText==='string'?body.userText.trim():'';
      const messageId=await appendSundayTurn(env.DB,draft.chatId,userText||null,reply);
      return Response.json({status:'ok',draftId:updated.id,messageId,reply,appliedCount,week:formatWeekDraftResponse(updated)},{headers:{'Cache-Control':'no-store'}});
    }catch(error){
      if(claimed)await saveWeekDraft(env.DB,{...claimed,status:'confirmed',backups}).catch(()=>{});
      return Response.json({message:error.message},{status:400});
    }
  }
  // Sunday Step 5 Undo: reverts workouts written on confirmation and restores any prior local sessions/gym plans.
  if(url.pathname==='/app/api/coach/week-summary/undo'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    const limited=await limitBody(request,SIGNED_IN_BODY_LIMIT);
    if(limited.response)return limited.response;
    try{
      const body=JSON.parse(await limited.request.text()||'{}')||{};
      const draft=await readWeekDraft(env.DB,body.draftId);
      if(!draft||(body.chatId!=null&&draft.chatId!==Number(body.chatId)))return Response.json({message:L('Návrh týdne neexistuje.','Week proposal not found.')},{status:404});
      if((draft.status==='confirmed'||draft.status==='confirming')&&Array.isArray(draft.backups)){
        const left=await undoDraftWeek(env,draft.backups,localToday());
        await bumpCacheVersion(env.DB);
        if(left.length){
          await saveWeekDraft(env.DB,{...draft,status:'confirmed',backups:left});
          throw new Error(L('Část týdne se nepodařilo vrátit, zkus to za chvíli znovu.','Part of the week could not be put back, try again in a moment.'));
        }
      }
      const updated=await saveWeekDraft(env.DB,{...draft,status:'undone',backups:null});
      return Response.json({status:'ok',draftId:updated.id,undone:true,week:formatWeekDraftResponse(updated)},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  // The coach's race-week message (coach-race-week.js): fuel, drinks and
  // pacing from the rules, no AI; null outside a run, ride or swim race's last six days.
  if(url.pathname==='/app/api/coach/race-week'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    try{return Response.json({status:'ok',raceWeek:await raceWeekFor(env,ctx)},{headers:{'Cache-Control':'no-store'}});}
    catch(error){return Response.json({message:error.message},{status:400})}
  }
  // The race week's first message (concept 09 page 8): the redesign app asks when
  // the coach chat opens; the server posts it once per race as a new chat.
  if(url.pathname==='/app/api/coach/race-week'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const week=await raceWeekFor(env,ctx),key=week?.race?.date;
      if(!week||!validTrainingDay(key))return Response.json({status:'ok',posted:null},{headers:{'Cache-Control':'no-store'}});
      const state=await getAthleteState(env.DB);
      if(state.posted?.race?.key===key)return Response.json({status:'ok',posted:null},{headers:{'Cache-Control':'no-store'}});
      // Once per race even when the chat opens twice at once (push_log).
      const claimed=await env.DB.prepare("INSERT INTO push_log(user_id,kind,local_date) VALUES(?,'coach-race-post',?) ON CONFLICT(user_id,kind,local_date) DO NOTHING").bind(env.DB.userId??env.USER_ID,key).run().then(r=>Boolean(Number(r?.meta?.changes)));
      return Response.json({status:'ok',posted:claimed?await postRaceWeek(env.DB,week):null},{headers:{'Cache-Control':'no-store'}});
    }catch(error){console.error('Race week message failed',error.message);return Response.json({message:error.message},{status:500});}
  }
  if(url.pathname==='/app/api/coach/week-ai'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const body=await request.json().catch(()=>({})),today=localToday(),start=validTrainingDay(body.start)?mondayOfDate(body.start):mondayOfDate(today);
      const note=typeof body.note==='string'?body.note.trim().slice(0,500):'',correction=typeof body.correction==='string'?body.correction.trim().slice(0,500):'';
      // "Opravit návrh": the athlete's correction of the AI's previous week.
      const previous=correction&&Array.isArray(body.previous)?body.previous.slice(0,28).filter(x=>validTrainingDay(x?.date)&&WEEK_SPORTS.includes(x?.sport)).map(x=>({date:x.date,sport:x.sport,minutes:Number(x.minutes)||null,environment:x.environment==='indoor'?'indoor':x.sport==='gym'?null:'outdoor',kind:KINDS.includes(x.kind)?x.kind:null})):[];
      const [prefs,state,inputs]=await Promise.all([getWeekPlan(env.DB,start),getAthleteState(env.DB),loadCoachInputs(env,ctx,internalAuth,today,{performance:true})]);
      if(!inputs.week.days.some(d=>d.date===start)){const extra=await handleDashboardApi(new Request('https://internal/app/api/week?start='+start),env,ctx,new URL('https://internal/app/api/week?start='+start));const data=await extra.json();inputs.week={...inputs.week,days:[...inputs.week.days,...(data.days||[])]};}
      const [weather,history,plan,triathlon,openWaterOf]=await Promise.all([weekForecast(env,ctx,prefs.location,start),planningHistory(env,start<today?start:today,84),planForWeek(env,ctx,start),inputs.focus?.sport==='triathlon'?triathlonHistory(env):null,swimOpenWater(env,inputs.focus)]);
      // A plan with swimming (an open-water race, an aquabike) reads the open-water setting too.
      const openWater=openWaterOf??(planSports(plan.plan||{}).includes('swim')?await swimOpenWater(env,inputs.focus,plan.plan):null);
      // The rules see an empty week, so they propose every day the athlete has time for.
      const strain=await weekCheckState(env,inputs,today).then(x=>({...x.strain,level:start>today?Math.max(0,x.strain.level-1):x.strain.level})).catch(()=>null);
      const rules=weekProposal({triathlon,openWater,prefs:{...prefs,days:prefs.days.map(()=>[])},state,start,today,week:inputs.week,fitness:inputs.fitness,health:inputs.health,focus:inputs.focus,weather,history,plan,strain});
      const fallback=rules.items.map(x=>({date:x.date,sport:x.sport==='strength'?'gym':x.sport,minutes:x.minutes,environment:x.sport==='gym'?null:x.environment,kind:null,focus:ROLE_FOCUS[x.role]||null,label:x.label||null,reason:x.reason||null,role:x.role||null,slot:x.slot||0,...(x.brick?{brick:true}:{})}));
      if(state.status&&state.status!=='active')return Response.json({status:'ok',start,ai:false,summary:null,items:[],warnings:rules.warnings},{headers:{'Cache-Control':'no-store'}});
      const dates=Array.from({length:7},(_,i)=>shiftDate(start,i)),weekDays=inputs.week.days.filter(d=>dates.includes(d.date));
      const usedByDate={},existingSports={},existingSessions=[];
      for(const d of weekDays){const list=sessionsOn(d);if(!list.length)continue;usedByDate[d.date]=list.reduce((n,a)=>n+(Number(a.durationHours)||0)*60,0);existingSports[d.date]=list.map(sportOf);existingSessions.push({date:d.date,sessions:list.map(a=>({sport:sportOf(a),name:a.name||null,minutes:Math.round((Number(a.durationHours)||0)*60)||null,done:(d.daily?.training?.completed||[]).includes(a)}))});}
      const coach=coachContext({...inputs,profile:inputs.profile,focus:inputs.focus,...await capabilitiesWithLevel(env.DB,engineSport(inputs.focus)).then(c=>({capabilities:c.capabilities,experience:c.level,experienceLevels:c.levels})).catch(()=>({capabilities:{}})),athleteFeedback:await feedbackSince(env,shiftDate(today,-28)),workoutRatings:await recentWorkoutRatings(env.DB,{since:shiftDate(today,-28),limit:12}),
        thresholds:await cached(env,ctx,'thresholds',()=>athleteThresholds(env)).catch(()=>null),now:localNow()});
      const readiness={score:coach.cyclingCoachV2?.readiness?.score??null,zone:coach.cyclingCoachV2?.readiness?.status||null,tsb:coach.cyclingCoachV2?.readiness?.tsb??null};
      delete coach.methodology;delete coach.cyclingCoachV2;
      const weekdayNames=L(['pondělí','úterý','středa','čtvrtek','pátek','sobota','neděle'],['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']);
      const facts={start,today,note:note||null,...(correction?{correction,previousProposal:previous}:{}),weekDays:dates.map((d,i)=>({date:d,weekday:weekdayNames[i]})),availabilityByDate:Object.fromEntries(dates.map(d=>[d,availabilityOn(prefs,d).minutes??null])),existingSessions,
        // The athlete's other sports this week (football training, a match): the plan works around them.
        ...(prefs.events?.some(d=>d.length)?{otherSports:dates.flatMap((date,i)=>(prefs.events[i]||[]).map(e=>({date,sport:typeName(e.type),kind:e.kind,minutes:e.minutes})))}:{}),
        rulesProposal:rules.items.map(x=>({date:x.date,sport:x.sport,minutes:x.minutes,environment:x.environment,role:x.role,label:x.label,...(x.brick?{brick:true}:{}),...(x.plan?{planSession:x.plan.kind}:{})})),...(rules.split?{triathlonSplit:splitFacts(rules.split)}:{}),...(openWater&&openWater!=='off'?{swimOpenWater:{setting:openWater,dueThisWeek:openWaterDue(start,openWater,inputs.focus?.event?.daysLeft??null)}}:{}),recoveryWeek:Boolean(rules.targets?.recovery),readiness,
        ...(strain?.level?{recentState:{level:strain.level,signs:strain.chips}}:{}),
        weather:Object.fromEntries(Object.entries(weather||{}).map(([d,w])=>[d,{max:w.max,rain:w.rain,wind:w.wind}])),
        trainingPlan:plan.pw?{name:plan.pw.template?.name||null,week:plan.pw.week,weeks:plan.pw.weeks,phase:plan.pw.spec?.phase||null}:null,coach,
        preferenceMemory:usedMemories(state).length?usedMemories(state):undefined};
      try{
        // Hard sessions the AI doesn't plan: in the calendar or done from the day before the week on.
        const fixedHard=inputs.week.days.filter(d=>d.date>=shiftDate(start,-1)&&d.date<=shiftDate(start,7)).flatMap(d=>[...(d.daily?.training?.planned||[]),...(d.daily?.training?.completed||[])].filter(a=>['ride','run'].includes(sportOf(a))&&isHardSession(a,sportOf(a))).map(()=>d.date));
        // A sport resting for a pain and the rules' running cap hold for the AI's week too (C6).
        const paused=pausedSports(state).flatMap(s=>s==='gym'?['gym','strength']:[s]),runCap=rules.targets?.runCap||(await computeWeekTargets(env,ctx,start,null).catch(()=>null))?.runCap||weeklyRunCap(history||[],start);
        const r=await proposeWeekAI(env,facts,{prefs,focus:inputs.focus,usedByDate,existingSports,planDays:rules.items.filter(x=>x.plan),fixedHard,split:rules.split||null,paused,runCap,rideCap:rules.targets?.rideCap||null});
        return Response.json({status:'ok',start,ai:true,summary:r.summary,items:keepBackLimits(r.items,rules.limits),warnings:rules.warnings},{headers:{'Cache-Control':'no-store'}});
      }catch(error){
        if(!error?.ai&&!/AI|souhlas|consent/i.test(String(error?.message||'')))console.error('Week AI failed',error?.message||error);
        return Response.json({status:'ok',start,ai:false,summary:null,items:fallback,warnings:rules.warnings,message:L('AI teď není dostupná, návrh je podle pravidel aplikace.', 'AI isn\'t available right now; the proposal follows the app\'s rules.')},{headers:{'Cache-Control':'no-store'}});
      }
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  // "Upravit s AI" in a session's detail (week-ai.js): a chip is a rule, a
  // sentence goes to the AI. Answers the session's new day, length, place and kind.
  if(url.pathname==='/app/api/workouts/adjust'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const body=await request.json().catch(()=>({})),today=localToday();
      const sport=WEEK_SPORTS.includes(body.sport)?body.sport:null,date=validTrainingDay(body.date)?body.date:null;
      if(!sport||!date)throw new Error(L('Neplatný trénink.', 'Invalid workout.'));
      const current={date,sport,minutes:Number(body.minutes)||60,environment:body.environment==='indoor'?'indoor':'outdoor',kind:sport==='gym'?'gym':KINDS.includes(body.kind)?body.kind:kindOfSystem(body.system),...(Number(body.tss)>0?{tss:Math.round(Math.min(1000,Number(body.tss)))}:{})};
      let changed;
      if(['shorter','easier','harder','indoor','outdoor'].includes(body.chip))changed={...adjustByChip(current,body.chip),note:null};
      else{
        const text=typeof body.text==='string'?body.text.trim():'';
        if(!text)throw new Error(L('Napiš, co změnit.', 'Write what to change.'));
        const start=mondayOfDate(date),prefs=await getWeekPlan(env.DB,start);
        const weekDays=Array.from({length:7},(_,i)=>shiftDate(start,i)).filter(d=>d>=today);
        const others=(Array.isArray(body.others)?body.others:[]).slice(0,20).filter(o=>validTrainingDay(o?.date)).map(o=>({date:o.date,sport:String(o.sport||''),kind:KINDS.includes(o.kind)?o.kind:kindOfSystem(o.system),minutes:Math.max(0,Math.min(600,Math.round(Number(o.minutes)||0)))||null}));
        const readiness=await todayReadiness(env,ctx,today).catch(()=>null);
        try{changed=await adjustByText(env,{session:current,request:text,weekDays,availabilityByDate:Object.fromEntries(weekDays.map(d=>[d,availabilityOn(prefs,d).minutes??null])),otherSessions:others,readiness:{score:readiness?.score??null,zone:readiness?.zone||null},prefs,today,preferenceMemory:usedMemories(await getAthleteState(env.DB).catch(()=>({})))});}
        catch(error){return Response.json({status:'unavailable',message:error?.ai?error.message:L('AI teď není dostupná. Použij rychlé volby.', 'AI isn\'t available right now. Use the quick options.')},{status:503});}
      }
      // The week plan's checks for this one session too (C6): a sport resting
      // for a pain, one long ride or run a week, the running cap.
      const others=(Array.isArray(body.others)?body.others:[]).slice(0,20).filter(o=>validTrainingDay(o?.date)).map(o=>({date:o.date,sport:String(o.sport||''),kind:KINDS.includes(o.kind)?o.kind:kindOfSystem(o.system),minutes:Math.max(0,Math.min(600,Math.round(Number(o.minutes)||0)))||null}));
      // The week the session lands in: its runs done and in the calendar (the rules' cap) and the other drafts.
      const landing=mondayOfDate(changed.date||date),weekCap=sport==='run'&&changed.sport==='run'&&changed.minutes>current.minutes?(await computeWeekTargets(env,ctx,landing,null).catch(()=>null))?.runCap||weeklyRunCap(await planningHistory(env,landing<today?landing:today,84).catch(()=>[]),landing):null;
      const runCap=weekCap?{...weekCap,cap:weekCap.cap==null?null:weekCap.cap-(Number(weekCap.committed)||0)}:null;
      changed=guardSessionChange(changed,current,{paused:pausedSports(await getAthleteState(env.DB).catch(()=>({}))),others,runCap});
      return Response.json({status:'ok',session:{...changed,focus:FOCUS_OF[changed.kind]||null}},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  // "Revize po tréninku" (week-revision.js): after a finished ride or run the
  // coach proposes changes to the next sessions; GET builds it once per new
  // session or rating, POST applies it ("Upravit") or keeps the plan ("Nechat").
  if(url.pathname==='/app/api/coach/revision'&&['GET','POST'].includes(request.method)){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.method==='POST'&&request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const today=localToday();
      if(request.method==='POST'){
        const body=await request.json().catch(()=>({})),date=[today,shiftDate(today,-1)].includes(body.date)?body.date:null;
        if(!date||!['apply','keep'].includes(body.decision))throw new Error(L('Tahle revize už neplatí.', 'This review has expired.'));
        const stored=await readRevision(env.DB,date);
        if(!stored||stored.status!=='pending')return Response.json({status:'ok',revision:stored},{headers:{'Cache-Control':'no-store'}});
        if(body.decision==='keep'){await decideRevision(env.DB,date,'kept');return Response.json({status:'ok',revision:{...stored,status:'kept'}},{headers:{'Cache-Control':'no-store'}});}
        assertTrainingAllowed(await getAthleteState(env.DB));
        const changes=[];
        for(const c of stored.changes||[]){
          if(c.date<today||!c.to?.workoutId){changes.push({...c,applied:false});continue;}
          try{
            const scheduled=await replacePlannedSession(env,c);
            changes.push({...c,applied:Boolean(scheduled),newEventId:scheduled?.eventId||null});
          }catch(error){console.error('Revision change failed',error.message);changes.push({...c,applied:false});}
        }
        const revision={...stored,changes,status:'applied'};
        await decideRevision(env.DB,date,'applied',{summary:stored.summary,changes,source:stored.source,...(stored.level?{level:stored.level}:{})});
        return Response.json({status:'ok',revision},{headers:{'Cache-Control':'no-store'}});
      }
      // Sick, injured or on a break: no review that would plan sessions the
      // status pauses ("Upravit" would be refused by assertTrainingAllowed).
      // With the cache's data version in one database trip.
      const [athlete]=await Promise.all([getAthleteState(env.DB).catch(()=>null),cacheVersion(env.DB)]);
      if(athlete?.status&&athlete.status!=='active')return Response.json({status:'ok',revision:null},{headers:{'Cache-Control':'no-store'}});
      const inputs=await loadCoachInputs(env,ctx,internalAuth,today),days=inputs.week?.days||[];
      const doneOn=d=>(days.find(x=>x.date===d)?.daily?.training?.completed||[]).filter(a=>['ride','run'].includes(sportOf(a)));
      // Today's sessions, else yesterday's when its revision still waits.
      let date=today,done=doneOn(today);
      if(!done.length){const y=shiftDate(today,-1),stored=await readRevision(env.DB,y);if(stored?.status==='pending')return Response.json({status:'ok',revision:shownRevision(liveRevision(stored,days,today),{today})},{headers:{'Cache-Control':'no-store'}});date=y;done=doneOn(y);if(!done.length||stored)return Response.json({status:'ok',revision:null},{headers:{'Cache-Control':'no-store'}});}
      // The day's feedback, efforts, ratings and stored revision: one database trip.
      const [given,reflections,ratings,stored]=await Promise.all([recentWorkoutFeedback(env.DB,date).catch(()=>[]),listReflections(env.DB,{date}).catch(()=>[]),workoutRatings(env.DB,date).catch(()=>[]),readRevision(env.DB,date)]);
      const feedback=given.filter(f=>f.date===date);
      // The effort given anywhere counts, not only on a library workout: the
      // "Jak to šlo?" rating (coach_reflections) and the RPE in Intervals.icu.
      for(const r of reflections)if((r.rpe!=null||r.notes)&&!feedback.some(f=>r.workoutId&&f.workoutId===r.workoutId))feedback.push({date,workoutId:r.workoutId||null,name:null,system:null,sport:null,rpe:r.rpe,notes:r.notes||null,completedPercent:null});
      for(const a of done){const rpe=Number(a.rpe??a.payload?.icu_rpe??a.payload?.perceived_exertion);if(rpe>0&&!feedback.some(f=>f.rpe!=null))feedback.push({date,workoutId:null,name:a.name||null,system:null,sport:sportOf(a),rpe,notes:null,completedPercent:null});}
      // "Sedělo ti sestavení tréninku?" of the day's rides and runs: a "Nesedělo" is never "went to plan".
      const planFit=ratings.filter(r=>['ride','run'].includes(r.sport)).map(r=>({sport:r.sport,rating:r.rating,text:r.text||null}));
      const signature=revisionSignature(done,feedback,planFit);
      // A decided revision stays decided; a waiting one is redone when a new session or rating came.
      if(stored&&(stored.signature===signature||stored.status!=='pending'))return Response.json({status:'ok',revision:shownRevision(liveRevision(stored,days,today),{today})},{headers:{'Cache-Control':'no-store'}});
      const upcoming=await upcomingSessions(env,days.filter(x=>x.date>date&&x.date>=today&&x.date<=shiftDate(date,6)));
      // The kind of a done session: its library workout, else its name, else its intensity (IF).
      const doneKind=(a,f)=>{if(f?.system)return kindOfSystem(f.system);const named=kindOfSystem(a.name,'');if(named&&named!=='endurance')return named;const p=a.payload||{},raw=Number(a.intensityFactor??p.icu_intensity),fi=raw>3?raw/100:raw;return fi>=.88?'threshold':fi>=.8?'tempo':fi>0?'endurance':named||null;};
      const doneFacts=done.map(a=>{const f=feedback.find(x=>x.system&&sportOf({type:x.sport})===sportOf(a))||feedback.find(x=>x.system);return {date,sport:sportOf(a),name:a.name||null,minutes:Math.round((Number(a.durationHours)||0)*60)||null,tss:Number(a.tss)||null,kind:doneKind(a,f)};});
      const readiness=await todayReadiness(env,ctx,today).catch(()=>null);
      const reviews=await rideReviewsForCoach(env,ctx,days.find(x=>x.date===date)?.daily?.training,date,inputs.fitness?.wellness).catch(()=>[]);
      const plans=new Map();const availabilityByDate={};
      for(const u of upcoming){const w=mondayOfDate(u.date);if(!plans.has(w))plans.set(w,await getWeekPlan(env.DB,w).catch(()=>null));const p=plans.get(w);availabilityByDate[u.date]=p?availabilityOn(p,u.date).minutes??null:null;}
      const facts={date,today,done:doneFacts,feedback:feedback.map(f=>({name:f.name,rpe:f.rpe,notes:f.notes,completedPercent:f.completedPercent})),planFit,reviews:reviews.map(r=>({name:r.name,plan:r.plan,verdict:r.verdict,findings:r.findings})),readiness:{score:readiness?.score??null,zone:readiness?.zone||null},upcoming,availabilityByDate,...(usedMemories(athlete).length?{preferenceMemory:usedMemories(athlete)}:{})};
      // A sport resting for a pain and the running caps of the week plan (C6): this week's
      // runs done and planned count against its cap; next week's runs keep the one-run cap.
      const weekStart=mondayOfDate(today),weekEnd=shiftDate(weekStart,6);
      const runOf=list=>(list||[]).filter(a=>sportOf(a)==='run').reduce((m,a)=>m+(Number(a.durationHours)||0)*60,0);
      const runCap=upcoming.some(u=>u.sport==='run')?{...weeklyRunCap(await planningHistory(env,today,84).catch(()=>[]),weekStart),committed:days.filter(d=>d.date>=weekStart&&d.date<=weekEnd).reduce((n,d)=>n+committedRunMinutes(d.date,today,runOf(d.daily?.training?.planned),runOf(d.daily?.training?.completed)),0)}:null;
      const r=upcoming.length?await reviseWeek(env,facts,{focus:inputs.focus,guards:{paused:pausedSports(athlete),runCap,weekEnd}}):{...rulesRevision({...facts,upcoming:[]}),source:'rules'};
      // Each change gets its workout now, so the card shows what replaces what.
      const changes=[];
      for(const c of r.changes||[]){
        const to=await generateReplacement(env,ctx,c);
        // The card shows the workout that was really built; a reason written for another kind goes.
        if(to)changes.push({...c,kind:to.kind,reason:to.kind===c.kind?c.reason:null,to});
      }
      // Changes that couldn't be built leave no promise behind in the summary.
      let summary=(r.changes||[]).length&&!changes.length?rulesRevision({...facts,upcoming:[]}).summary:r.summary,level=null;
      // A step harder (week-revision.js levelStep) when the review itself changes nothing: on with the app that
      // shows the level (LEVEL_STEP; version 1.1.2).
      // Never over a session that did not suit or felt very hard.
      if(env.LEVEL_STEP==='true'&&!(r.changes||[]).length&&date===today&&upcoming.length&&!planFit.some(f=>f.rating==='bad')&&!feedback.some(f=>Number(f.rpe)>=9)){
        const rise=await levelRise(env.DB,date).catch(()=>null);
        if(rise){
          const wellness=inputs.fitness?.wellness||[],form=[...wellness].reverse().find(w=>w.id<=today&&Number(w.ctl)>0),load=workloadMetrics(wellness,shiftDate(today,-1));
          // Every planned session counts as "another session that day", gym for its own rule.
          const others=days.filter(d=>d.date>today).flatMap(d=>(d.daily?.training?.planned||[]).filter(a=>!['ride','run'].includes(sportOf(a))).map(a=>({eventId:String(a.id||''),date:d.date,sport:sportOf(a),kind:sportOf(a)==='gym'?'gym':'other'})));
          // Today's gym, done or still planned, and a ride or run still planned today count as the day before.
          const now=days.find(d=>d.date===today)?.daily?.training,gymToday=[...(now?.completed||[]),...(now?.planned||[])].filter(a=>sportOf(a)==='gym').map(()=>({date:today,sport:'gym',kind:'gym'}));
          const laterToday=(now?.planned||[]).filter(a=>['ride','run'].includes(sportOf(a))&&!(now?.completed||[]).some(c=>sportOf(c)===sportOf(a))).map(a=>({date:today,sport:sportOf(a),kind:kindOfSystem(a.name)}));
          const step=levelStep({rise,upcoming:[...upcoming,...others],done:[...doneFacts,...gymToday,...laterToday],until:shiftDate(date,5),readiness:facts.readiness,loadSign:load.acwr.level==='wellAbove'||load.monotony.high&&!['wellBelow','below'].includes(load.acwr.level),tsb:form?Number(form.ctl)-Number(form.atl):null,phase:racePhase(inputs.focus?.event?.daysLeft,inputs.focus?.event)});
          const [c]=step?sanitizeChanges([step.change],upcoming,{done:doneFacts,availabilityByDate:{...availabilityByDate,...(step&&availabilityByDate[upcoming.find(u=>u.eventId===step.change.eventId)?.date]==null?{[upcoming.find(u=>u.eventId===step.change.eventId)?.date]:step.change.minutes}:{})},readiness:facts.readiness,paused:pausedSports(athlete),runCap,weekEnd}):[];
          const to=c&&c.kind===step.change.kind&&c.minutes>(c.from?.minutes||0)?await generateReplacement(env,ctx,c):null;
          if(to&&to.kind===c.kind&&to.minutes>(c.from?.minutes||0)){changes.push({...c,to});level=step.level;summary=levelStepSummary({sport:rise.sport,system:rise.system,date:c.date});}
        }
      }
      const revision=await saveRevision(env.DB,{date,signature,revision:{summary,changes,source:level?'rules':r.source,...(level?{level}:{}),...(!level&&r.aiGenerated&&summary===r.summary?{aiGenerated:true}:{})}});
      return Response.json({status:'ok',revision},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  // "Kontrola týdne" on Today (week-check.js): every morning the next seven
  // days of the calendar against the athlete's state and the form ahead; the
  // card shows only changes. "Upravit" moves, cancels or eases the sessions and
  // puts stretching in place of a gym; "Nechat" keeps the plan for the day.
  if(url.pathname==='/app/api/coach/week-check'&&['GET','POST'].includes(request.method)){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.method==='POST'&&request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    const noStore={headers:{'Cache-Control':'no-store'}};
    try{
      const today=localToday();
      if(request.method==='POST'){
        const body=await request.json().catch(()=>({}));
        if(body.date!==today||!['apply','keep','undo'].includes(body.decision))throw new Error(L('Tahle kontrola už neplatí.', 'This check has expired.'));
        const stored=await readWeekCheck(env.DB,today);
        // "Vrátit" after two easy days: the eased session goes, the planned one and the gym come back.
        if(body.decision==='undo'){
          if(stored?.status!=='applied'||!stored.undo)return Response.json({status:'ok',check:shownWeekCheck(stored,{today})},noStore);
          let left=0;
          for(const c of stored.changes||[]){
            if(!c.back||c.restored)continue;
            try{
              const from=String(c.id).replace(/^planned:/,'');
              if(c.back.newId&&c.back.newId!==c.id){
                const easy=(await localWorkout(env.DB,c.back.newId.replace(/^planned:/,'')).catch(()=>null))?.status;
                if(easy==='scheduled')await deletePlannedEvent(env,{eventId:c.back.newId});
              }
              if(c.back.recoveryId)await updateRecovery(env.DB,c.back.recoveryId,{remove:true});
              if((await localWorkout(env.DB,from))?.status==='deleted'){
                await restoreLocalWorkout(env,from,c.back.link?{...c.back.link,scheduled_date:c.back.link.scheduled_date||c.date}:null);
                // The gym's exercises were cancelled with it (planned-events.js).
                if(c.sport==='gym')await restoreGymPlan(env.DB,c.date);
              }
              c.restored=true;
            }catch(error){left++;console.error('Week check change not restored',c.id,error.message);}
          }
          await decideWeekCheck(env.DB,today,left?'applied':'kept',{summary:stored.summary,chips:stored.chips,changes:stored.changes,undo:true,note:stored.note});
          await bumpCacheVersion(env.DB);
          if(left)throw new Error(L('Část plánu se nepodařilo vrátit, zkus to za chvíli.','Part of the plan could not be restored, try again in a moment.'));
          return Response.json({status:'ok',check:null},noStore);
        }
        if(!stored||stored.status!=='pending')return Response.json({status:'ok',check:stored},noStore);
        if(body.decision==='keep'){await decideWeekCheck(env.DB,today,'kept');return Response.json({status:'ok',check:{...stored,status:'kept'}},noStore);}
        assertTrainingAllowed(await getAthleteState(env.DB));
        const changes=[];
        for(const c of stored.changes||[]){
          // What "Vrátit" needs (two easy days): the plan's link to its workout, the easy session put in its place, the stretching added.
          const back=stored.undo?{link:await env.DB.prepare('SELECT sport,workout_id,family,scheduled_date,environment,intervals_external_id FROM workout_schedule_links WHERE user_id=? AND intervals_event_id=? ORDER BY id DESC LIMIT 1').bind(env.DB.userId,String(c.id).replace(/^planned:/,'')).first().catch(()=>null)}:null;
          try{
            if(c.date<today){changes.push({...c,applied:false});continue;}
            if(c.type==='move'){
              await movePlannedEvent(env,{eventId:c.id,date:c.to.date});
              // A gym moved next to another gym is lighter: its stored plan shortened (gym-trim.js).
              if(c.sport==='gym'&&c.to.minutes){const plan=await readGymPlan(env.DB,c.to.date),trimmed=plan.stored?trimGymPlan(plan.values,c.to.minutes):null;if(trimmed)await saveGymPlan(env.DB,c.to.date,trimmed.values);}
            }
            else if(c.type==='cancel')await deletePlannedEvent(env,{eventId:c.id});
            else if(c.type==='recovery'){await deletePlannedEvent(env,{eventId:c.id});const added=await addRecovery(env.DB,{date:c.date,kind:'stretch'});if(back)back.recoveryId=added?.id??null;}
            // The easy session's id is kept as soon as it exists; one that was on the day before is not this change's to take back.
            else if(c.type==='ease'){const scheduled=c.to?.workoutId?await replacePlannedSession(env,{eventId:c.id,date:c.date,environment:c.environment||'outdoor',to:c.to},s=>{if(back&&s.status==='ok')back.newId=s.eventId||null;}):null;if(!scheduled){changes.push({...c,applied:false});continue;}}
            changes.push({...c,applied:true,...(back?{back}:{})});
          }catch(error){console.error('Week check change failed',error.message);changes.push({...c,applied:false,...(back?{back}:{})});}
        }
        const check={...stored,changes,status:'applied'};
        await decideWeekCheck(env.DB,today,'applied',{summary:stored.summary,chips:stored.chips,changes,...(stored.undo?{undo:true,note:stored.note}:{})});
        return Response.json({status:'ok',check:{...check,decidedAt:new Date().toISOString()}},noStore);
      }
      // The state, the day's check and the cache's data version in one database trip.
      const [athlete,stored]=await Promise.all([getAthleteState(env.DB).catch(()=>null),readWeekCheck(env.DB,today),cacheVersion(env.DB)]);
      if(athlete?.status&&athlete.status!=='active')return Response.json({status:'ok',check:null},noStore);
      // A decided check stays decided for the day.
      if(stored&&stored.status!=='pending')return Response.json({status:'ok',check:shownWeekCheck(stored,{today})},noStore);
      const inputs=await loadCoachInputs(env,ctx,internalAuth,today),to=shiftDate(today,6);
      const days=(inputs.week?.days||[]).filter(d=>d.date>=today&&d.date<=to);
      // The coach's own offer for today and a revision after a workout keep their sessions.
      const [checked,sessions,freeOn,revision]=await Promise.all([weekCheckState(env,inputs,today),weekCheckSessions(env,days),weekCheckFreeOn(env,Array.from({length:10},(_,i)=>shiftDate(today,i))),readRevision(env.DB,today).catch(()=>null)]);
      // The load's own signs count in the morning check (week-check.js withLoadSigns), on with version 1.1.2 (WEEK_LOAD_SIGNS).
      // Read as of yesterday, so today's not yet done day does not count as a rest day and the signs hold all day. Not in a
      // taper, and an alike week below the usual load is no sign.
      const workload=env.WEEK_LOAD_SIGNS==='true'&&racePhase(inputs.focus?.event?.daysLeft,inputs.focus?.event)!=='taper'?workloadMetrics(inputs.fitness?.wellness||[],shiftDate(today,-1)):null;
      const state=workload?{...checked,strain:withLoadSigns(checked.strain,{spike:workload.acwr.level==='wellAbove',monotonous:workload.monotony.high&&!['wellBelow','below'].includes(workload.acwr.level)})}:checked;
      const taken=new Set([...(athlete?.nudge?.status==='pending'&&athlete.nudge.day===today?[athlete.nudge.eventId]:[]),...(revision?.status==='pending'?(revision.changes||[]).map(c=>c.eventId):[])]);
      // Two easy days: on with the app that shows their note and "Vrátit" (EASY_DAYS; version 1.1.2).
      const o=env.EASY_DAYS==='true'?weekCheckOverload(inputs,today,state):null;
      const list=sessions.map(s=>taken.has(s.id)?{...s,fixed:true}:s);
      const signature=checkSignature(list,state.strain,state.readiness,o);
      if(stored&&stored.signature===signature)return Response.json({status:'ok',check:shownWeekCheck(stored,{today})},noStore);
      const r=checkWeek({today,from:today,to,sessions:list,done:state.done,start:state.start,strain:state.strain,readiness:state.readiness,freeOn,morning:true,overload:o});
      // An eased ride or run gets its workout now, so the card shows what replaces what.
      const changes=[];
      for(const c of r.changes){
        if(c.type==='ease'){
          const s=list.find(x=>x.id===c.id),built=await generateReplacement(env,ctx,{date:c.date,sport:c.sport,environment:s?.environment||'outdoor',minutes:c.to.minutes,kind:c.to.kind});
          if(built)changes.push({...c,environment:s?.environment||'outdoor',to:{...c.to,workoutId:built.workoutId,name:built.name,minutes:built.minutes,kind:built.kind}});
        }else changes.push(c.type==='recovery'?{...c,to:{minutes:stretchMinutes()}}:c);
      }
      // Two easy days: the sentence says why, so no chips; "Vrátit" puts the sessions back until the day ends.
      const easy=r.reason==='overload';
      const check=changes.length?{summary:checkSummary({...r,changes,strain:state.strain,today,overload:o}),chips:easy?[]:checkChips({strain:state.strain,lowest:r.lowest,floor:r.floor,today}),changes,...(easy?{undo:true,note:L('Změní se i v Intervals.icu a v hodinkách. Jde to vrátit.','Also updates Intervals.icu and your watch. You can undo it.')}:{})}:{summary:null,chips:[],changes:[]};
      const saved=await saveWeekCheck(env.DB,{date:today,signature,check});
      return Response.json({status:'ok',check:shownWeekCheck(saved,{today})},noStore);
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  // "Kontrola týdne" in Plán týdne: the week built there (not yet saved, as
  // `sessions` with the app's keys) with the calendar's sessions of that week,
  // checked the same way. The app changes its drafts on "Upravit".
  if(url.pathname==='/app/api/coach/week-check/draft'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const body=await request.json().catch(()=>({})),today=localToday(),start=validTrainingDay(body.start)?mondayOfDate(body.start):mondayOfDate(today),last=shiftDate(start,6);
      const from=start>today?start:today;
      if(from>last)return Response.json({status:'ok',check:null},{headers:{'Cache-Control':'no-store'}});
      const ROLE_KIND={quality:'threshold',long:'long',endurance:'endurance',recovery:'recovery'};
      const drafts=(Array.isArray(body.sessions)?body.sessions:[]).slice(0,28).filter(x=>validTrainingDay(x?.date)&&x.date>=from&&x.date<=last&&['ride','run','swim','gym'].includes(x?.sport)&&x.key).map(x=>{
        const minutes=Math.max(10,Math.min(MAX_MINUTES.ride,Math.round(Number(x.minutes)||60))),kind=x.sport==='gym'?'gym':KINDS.includes(x.kind)&&x.kind!=='gym'?x.kind:x.system?kindOfSystem(x.system):ROLE_KIND[x.role]||null;
        return {id:String(x.key).slice(0,64),date:x.date,sport:x.sport,minutes,kind:kind||kindOfPlanned({sport:x.sport,name:x.name,minutes}),name:typeof x.name==='string'?x.name.slice(0,120):null};
      });
      if(!drafts.length)return Response.json({status:'ok',check:null},{headers:{'Cache-Control':'no-store'}});
      const inputs=await loadCoachInputs(env,ctx,internalAuth,today);
      if(!inputs.week.days.some(d=>d.date===start)){const extra=await handleDashboardApi(new Request('https://internal/app/api/week?start='+start),env,ctx,new URL('https://internal/app/api/week?start='+start));const data=await extra.json();inputs.week={...inputs.week,days:[...inputs.week.days,...(data.days||[])]};}
      const days=inputs.week.days.filter(d=>d.date>=today&&d.date<=last);
      const [state,calendar,freeOn]=await Promise.all([weekCheckState(env,inputs,today),weekCheckSessions(env,days),weekCheckFreeOn(env,Array.from({length:7},(_,i)=>shiftDate(start,i)))]);
      // The calendar's sessions count but stay; between today and the week they carry the form.
      const sessions=[...drafts,...calendar.map(s=>({...s,fixed:true}))];
      const r=checkWeek({today,from,to:last,sessions,done:state.done,start:state.start,strain:state.strain,readiness:state.readiness,freeOn,morning:from===today,moveUntil:last});
      const changes=r.changes.filter(c=>drafts.some(d=>d.id===c.id)).map(c=>c.type==='recovery'?{...c,to:{minutes:stretchMinutes()}}:c);
      const check=changes.length?{summary:checkSummary({...r,changes,strain:state.strain,today}),chips:checkChips({strain:state.strain,lowest:r.lowest,floor:r.floor,today}),changes}:null;
      return Response.json({status:'ok',check},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  if(url.pathname==='/app/api/coach/week-recalc'&&['GET','POST'].includes(request.method)){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.method==='POST'&&request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    const noStore={headers:{'Cache-Control':'no-store'}};
    const loadWeekGymPlans=async(db,weekStart)=>{
      await ensureGymPlans(db);
      const end=shiftDate(weekStart,6);
      const [plansRes,cancelRes]=await Promise.all([
        db.prepare('SELECT workout_date,values_json FROM gym_plans WHERE user_id=? AND workout_date>=? AND workout_date<=?').bind(env.USER_ID,weekStart,end).all(),
        db.prepare('SELECT workout_date FROM gym_plan_cancellations WHERE user_id=? AND workout_date>=? AND workout_date<=?').bind(env.USER_ID,weekStart,end).all()
      ]);
      const cancelled=new Set((cancelRes.results||[]).map(r=>r.workout_date));
      const out={};
      for(const row of plansRes.results||[]){
        let values=[];try{values=JSON.parse(row.values_json||'[]');}catch{continue;}
        const logged=gymSheetLogged(values);
        out[row.workout_date]={stored:true,cancelled:cancelled.has(row.workout_date),title:String(values?.[2]?.[3]||L('Posilovna','Gym')),minutes:gymPlanMinutes(values)||60,logged};
      }
      return out;
    };
    // The options a recalculated gym day is generated with; `asked` is the offered time before fitGyms shortened it.
    const gymOptions=(target,taste)=>({durationMinutes:target.asked||target.minutes,weeklyGymDays:target.weeklyGymDays||undefined,focus:target.gymFocus||undefined,
      focusMuscles:!target.gymFocus&&target.gymSplit==='push'?['chest','front_delts','side_delts','triceps','abs']:!target.gymFocus&&target.gymSplit==='pull'?['lats','upper_back','rear_delts','biceps','abs']:undefined,
      likedExercises:taste.liked,dislikedExercises:taste.disliked});
    // Each offered gym day is built once to see its real length, so the offer never promises more time than the workout gets.
    const fitGyms=async(recalc,today,recovery)=>{
      const none={strengthContext:null,taste:{liked:[],disliked:[]}};
      if(!Object.values(recalc.modes).some(m=>m.days.some(d=>d.to.sport==='gym'||d.alt?.sport==='gym')))return none;
      const [strengthContext,taste]=await Promise.all([buildStrengthContext(env,today).catch(()=>null),exercisePreferences(env.DB).catch(()=>none.taste)]);
      // Fitted only on a day that is not green, as the offer was: Apply then saves the length the offer showed.
      if(recovery&&strengthContext?.status==='ok')fitRecalcGymDays(recalc,(day,to)=>{try{return generateStrengthPlan({...strengthContext,date:day.date},gymOptions(to,taste)).timing?.sessionMinutes;}catch{return 0;}},recovery);
      return {strengthContext,taste};
    };
    try{
      const today=localToday();
      if(request.method==='GET'){
        const start=mondayOfDate(today);
        const [athlete,stored,prefs,inputs,gymPlans]=await Promise.all([
          getAthleteState(env.DB).catch(()=>null),
          readWeekRecalcState(env.DB,start).catch(()=>null),
          getWeekPlan(env.DB,start).catch(()=>null),
          loadCoachInputs(env,ctx,internalAuth,today),
          loadWeekGymPlans(env.DB,start).catch(()=>({}))
        ]);
        if(athlete?.status&&athlete.status!=='active')return Response.json({status:'ok',recalc:null},noStore);
        const readiness=readinessFor({date:today,google:inputs.health?.wellness||[],intervals:inputs.fitness?.wellness||[],sessions:inputs.health?.sleep||[],profile:inputs.profile||{},checkin:inputs.checkin});
        const runCap=(await computeWeekTargets(env,ctx,start,null).catch(()=>null))?.runCap||null;
        const recalc=buildWeekRecalc({weekStart:start,today,days:inputs.week?.days||[],gymPlans,prefs,readiness,runCap});
        if(!recalc)return Response.json({status:'ok',recalc:null},noStore);
        if(recalcDecided(stored,recalc))return Response.json({status:'ok',recalc:null},noStore);
        // Only on a day the readiness is not green: that is when the generator shortens a session, and this builds the strength context.
        if(readiness?.zone&&readiness.zone!=='green')await fitGyms(recalc,today,true);
        return Response.json({status:'ok',recalc},noStore);
      }
      const body=await request.json().catch(()=>({}));
      const start=validTrainingDay(body.weekStart)?mondayOfDate(body.weekStart):mondayOfDate(today);
      if(body.decision==='keep'){
        await saveWeekRecalcState(env.DB,{weekStart:start,signature:String(body.signature||'').slice(0,128),status:'kept'});
        return Response.json({status:'ok',kept:true},noStore);
      }
      if(body.decision==='undo'){
        const stored=await readWeekRecalcState(env.DB,start);
        if(stored?.status==='applied'&&Array.isArray(stored.payload?.backups)){
          const left=await undoRecalcBackups(stored.payload.backups,{
            // Already deleted in the app on an earlier tap whose sync failed: that step is done.
            deletePlannedEvent:c=>deletePlannedEvent(env,c).catch(async error=>{if(String(c.eventId).includes('local-')&&await localWorkoutGone(env,c.eventId))return;throw error;}),
            cancelGymPlan:date=>cancelGymPlan(env.DB,date),
            // Put back already on an earlier tap whose sync failed: that step is done.
            restoreLocalWorkout:(id,link)=>restoreLocalWorkout(env,id,link).catch(async error=>{if(await localWorkoutBack(env,id))return;throw error;}),
            restoreEvent:async(event,oldId)=>{const local=await storeLocalEvent(env.DB,event,{key:'recalc-restore:'+oldId});await syncLocalWorkout(env,local.id).catch(()=>{});},
            // The calendar entry is saved in the app first and synced after (a failed sync is retried there),
            // so a failure here means the entry is missing: the item stays for the next tap.
            restoreGym:async(date,values,time)=>{
              await saveGymPlan(env.DB,date,values);
              await restoreGymPlan(env.DB,date);
              await writeStrengthPlanToIntervals(env,{date,rows:values.slice(7),planName:values[2]?.[3]||L('Posilovna','Gym'),rationale:values[3]?.[1]||''},{durationMinutes:gymPlanMinutes(values)||60,...(time?{startTime:time}:{})});
            }
          });
          await bumpCacheVersion(env.DB);
          // An Apply that ran meanwhile keeps its own backups (settleWeekRecalcUndo).
          await settleWeekRecalcUndo(env.DB,{weekStart:start,read:stored,left});
          if(left.length)throw new Error(L('Část týdne se nepodařilo vrátit, zkus to za chvíli znovu.','Part of the week could not be put back, try again in a moment.'));
        }
        return Response.json({status:'ok',undone:true},noStore);
      }
      if(body.decision!=='apply')throw new Error(L('Neplatná volba.','Invalid choice.'));
      const athlete=await getAthleteState(env.DB);
      assertTrainingAllowed(athlete);
      const [prefs,inputs,gymPlans]=await Promise.all([
        getWeekPlan(env.DB,start).catch(()=>null),
        loadCoachInputs(env,ctx,internalAuth,today),
        loadWeekGymPlans(env.DB,start).catch(()=>({}))
      ]);
      const readiness=readinessFor({date:today,google:inputs.health?.wellness||[],intervals:inputs.fitness?.wellness||[],sessions:inputs.health?.sleep||[],profile:inputs.profile||{},checkin:inputs.checkin});
      const runCap=(await computeWeekTargets(env,ctx,start,null).catch(()=>null))?.runCap||null;
      const recalc=buildWeekRecalc({weekStart:start,today,days:inputs.week?.days||[],gymPlans,prefs,readiness,runCap});
      if(!recalc)throw new Error(L('Týden není potřeba přepočítávat.','The week does not need recalculating.'));
      const {strengthContext,taste}=await fitGyms(recalc,today,Boolean(readiness?.zone&&readiness.zone!=='green'));
      // Only what the offer showed is saved: the week built (and fitted) again must show the same (an app that sends no signature is older).
      if(body.signature!=null&&String(body.signature)!==recalc.signature)return Response.json({status:'changed',recalc,message:L('Týden se mezitím změnil. Podívej se na nový návrh.','The week changed in the meantime. Have a look at the new offer.')},{status:409,...noStore});
      const mode=body.mode==='rethink'?'rethink':'volume';
      const selectedDates=new Set(Array.isArray(body.dates)?body.dates.filter(d=>validTrainingDay(d)&&d>=today):[]);
      const dayPlans=(recalc.modes[mode]?.days||[]).filter(d=>selectedDates.has(d.date));
      if(!dayPlans.length)throw new Error(L('Vyber alespoň jeden den.','Choose at least one day.'));
      const choices=body.choices&&typeof body.choices==='object'?body.choices:{};
      const builtGyms=[],applied=[],backups=[];
      let failed=null,skipped=0;
      // What a day held before, for Vrátit: a local workout with its library link, or the copy of one
      // that is only in Intervals.icu, and the start time of its gym.
      const oldSession=async(eventId)=>{
        const localId=String(eventId).startsWith('planned:local-')?String(eventId).replace(/^planned:/,''):null;
        if(localId){
          const link=await env.DB.prepare('SELECT sport,workout_id,family,scheduled_date,environment,intervals_external_id FROM workout_schedule_links WHERE user_id=? AND intervals_event_id=?').bind(env.USER_ID,localId).first();
          return {oldLocalEventId:localId,...(link?{link}:{})};
        }
        const row=await env.DB.prepare("SELECT payload_json FROM health_datapoints WHERE user_id=? AND source_family='intervals' AND data_type='planned-workout' AND external_id=?").bind(env.USER_ID,eventId).first();
        if(!row)return {};
        const{id:_id,external_id:_ext,...event}=JSON.parse(row.payload_json);
        return {oldEvent:event,oldEventId:eventId};
      };
      const dayRows=async date=>(await env.DB.prepare("SELECT external_id,start_time,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local') AND data_type='planned-workout' AND start_time>=? AND start_time<?").bind(env.USER_ID,date,shiftDate(date,1)).all()).results||[];
      const strengthOf=row=>{try{return isStrengthEvent(JSON.parse(row.payload_json));}catch{return false;}};
      const localGone=id=>localWorkoutGone(env,id);
      const timeOf=row=>/T(\d{2}:\d{2})/.exec(String(row?.start_time||''))?.[1]||null;
      for(const dp of dayPlans)try{
        const useAlt=mode==='rethink'&&choices[dp.date]==='alt'&&dp.alt;
        const target=useAlt?dp.alt:dp.to;
        // A read that fails stops this day: an unread plan must not count as none.
        const prevGym=await readGymPlan(env.DB,dp.date,{includeCancelled:true});
        const oldGymValues=prevGym?.stored&&!prevGym.cancelled?prevGym.values:null;
        const gymRows=(await dayRows(dp.date)).filter(strengthOf);
        // The stored plan's own event (its plan puts it back on Vrátit), and its time, not an imported strength workout's.
        // A gym event of the app's plans (key health-strength-<day>, also one moved here from another day) is the stored plan's.
        const localIds=oldGymValues?gymRows.map(r=>String(r.external_id||'')).filter(x=>x.startsWith('planned:')).map(x=>x.slice(8)):[];
        const planRows=localIds.length?((await env.DB.prepare(`SELECT id,event_key FROM local_workouts WHERE user_id=? AND event_key LIKE 'health-strength-%' AND id IN (${localIds.map(()=>'?').join(',')})`).bind(env.USER_ID,...localIds).all()).results||[]):[];
        // Only one is the stored plan's (the day's own key first): any other gym of the app's plans is kept as that event.
        const planRow=planRows.find(r=>r.event_key==='health-strength-'+dp.date)||planRows[0];
        const ownPlan=r=>Boolean(planRow)&&r.external_id==='planned:'+planRow.id;
        const oldGymTime=timeOf(gymRows.find(ownPlan)||gymRows[0]);
        if(target.sport==='gym'){
          if(!strengthContext||strengthContext.status!=='ok'){skipped++;continue;}
          const ctxForDay={...strengthContext,date:dp.date,strength:{...strengthContext.strength,plannedSessions:[...(strengthContext.strength?.plannedSessions||[]).filter(s=>s.date!==dp.date),...builtGyms]}};
          const plan=generateStrengthPlan(ctxForDay,gymOptions(target,taste));
          // Kept before the old plan is written over, so Vrátit has it even when a later step fails.
          const backup={date:dp.date,oldGymValues,oldGymTime,newGym:!oldGymValues,newEventId:null};
          backups.push(backup);
          await writeStrengthPlanToDb(env.DB,plan);
          await markGymForMorning(env,plan.date).catch(error=>console.error('Gym morning mark failed',error.message));
          const startTime=parseTimeWindow(availabilityOn(prefs,dp.date).window)?.start||'00:00';
          // The length this day really got (it is built after the days before it, so it can differ from the offer).
          const asked=target.asked||target.minutes,real=Number(plan.timing?.sessionMinutes)||0,minutes=real>0&&real<asked-10?Math.ceil(real/5)*5:asked;
          const iv=await writeStrengthPlanToIntervals(env,plan,{durationMinutes:minutes,startTime}).catch(()=>null);
          builtGyms.push(plannedSessionFromRows(dp.date,plan.rows));
          // The calendar entry is saved before it is sent: a failed send still leaves it, so Vrátit deletes it too.
          if(!oldGymValues){const local=iv?.eventId?{id:iv.eventId}:await env.DB.prepare('SELECT id FROM local_workouts WHERE user_id=? AND event_key=?').bind(env.USER_ID,'health-strength-'+dp.date).first().catch(()=>null);if(local?.id)backup.newEventId='planned:'+local.id;}
          applied.push({date:dp.date,sport:'gym',title:plan.planName,minutes});
        }else{
          const g=await generateReplacement(env,ctx,{date:dp.date,sport:target.sport,environment:target.environment||'outdoor',minutes:target.minutes,kind:target.kind||'endurance'});
          if(!g?.workoutId){skipped++;continue;}
          if(dp.eventId&&dp.sport!=='gym'){
            const old=await oldSession(dp.eventId);
            // Kept as soon as the new session is in, before the old one is deleted (which can fail).
            // The old session joins the backup only once its deletion went through, so Vrátit never makes a second copy.
            let backup=null,scheduled=null;
            try{
              scheduled=await replacePlannedSession(env,{eventId:dp.eventId,date:dp.date,environment:target.environment||'outdoor',to:g},s=>{
                if(s.eventId===dp.eventId)return;
                // A session that was on the day already is not new: Vrátit leaves it.
                backup={date:dp.date,newEventId:s.status==='already_scheduled'?null:s.eventId};
                backups.push(backup);
              });
            }catch(error){
              // A local workout is deleted before it is synced: when only the sync failed, it is gone and joins the backup.
              if(backup&&old.oldLocalEventId&&await localGone(old.oldLocalEventId))Object.assign(backup,old,{oldEventDeleted:true});
              throw error;
            }
            if(!scheduled){skipped++;continue;}
            if(backup)Object.assign(backup,old,{oldEventDeleted:Boolean(old.oldLocalEventId)});
            applied.push({date:dp.date,sport:target.sport,title:g.name,minutes:g.minutes,...(g.aiGenerated?{aiGenerated:true}:{})});
          }else{
            // The new session is saved first: the gym goes only once it is in, so a failed save leaves the day as it was.
            // Every strength event is kept as that event, except the stored plan's own, which its plan puts back.
            const olds=await Promise.all(gymRows.map(r=>ownPlan(r)?null:oldSession(r.external_id)));
            const scheduled=await scheduleWorkoutInIntervals(env,env.DB,{workoutId:g.workoutId,date:dp.date,confirm:true,environment:target.environment||'outdoor'});
            backups.push({date:dp.date,oldGymValues,oldGymTime,newEventId:scheduled?.status==='already_scheduled'?null:scheduled?.eventId||null});
            applied.push({date:dp.date,sport:target.sport,title:g.name,minutes:g.minutes,...(g.aiGenerated?{aiGenerated:true}:{})});
            for(const [i,row] of gymRows.entries()){
              try{await deletePlannedEvent(env,{eventId:row.external_id});}catch{skipped++;if(!(olds[i]?.oldLocalEventId&&await localGone(olds[i].oldLocalEventId)))continue;}
              if(olds[i])backups.push({date:dp.date,...olds[i],oldEventDeleted:Boolean(olds[i].oldLocalEventId)});
            }
            await cancelGymPlan(env.DB,dp.date).catch(()=>{});
          }
        }
      }catch(error){failed=error;console.error('Week recalc apply failed',dp.date,error?.message||error);break;}
      // Saved whenever something changed, so Vrátit can put back even a half-done recalculation. A second
      // Apply after a half-done one keeps the first one's backups: they hold the week as it was.
      // Added to what an earlier Apply left in one statement, so a double tap keeps both (appendWeekRecalcApplied).
      if(backups.length){
        await appendWeekRecalcApplied(env.DB,{weekStart:start,signature:recalc.signature,mode,applied,backups});
        await bumpCacheVersion(env.DB);
      }
      if(!applied.length)throw new Error(failed?.message||L('Přepočet se nepovedl. Zkus to prosím znovu.','The recalculation did not work. Please try again.'));
      return Response.json({status:'ok',applied,count:applied.length,...(failed||skipped?{message:L('Část týdne se nepodařilo přepočítat. Klepni na Vrátit, nebo to zkus znovu.','Part of the week could not be recalculated. Tap Undo, or try again.')}:{})},noStore);
    }catch(error){return Response.json({message:error.message},{status:400})}
  }
  {const r=await handleAccountApi(request,env,ctx,url,session,internalAuth);if(r!==undefined)return r;}
  if(url.pathname==='/app/api/food/recipes'){
    if(request.method==='GET')return Response.json({status:'ok',recipes:await listRecipes(env.DB)},{headers:{'Cache-Control':'no-store'}});
    if(['POST','PATCH','DELETE'].includes(request.method)){
      if(!session.signedIn||request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
      try{const body=await request.json();if(request.method==='DELETE'){await deleteRecipe(env.DB,body.id);return Response.json({status:'ok'});}return Response.json({status:'ok',recipe:await saveRecipe(env.DB,body)});}catch(error){return Response.json({message:error.message},{status:400});}
    }
  }
  if(url.pathname==='/app/api/food/personal'&&['PATCH','DELETE'].includes(request.method)){
    if(!session.signedIn||request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{const body=await request.json();if(!body.id)throw new Error(L('Chybí potravina.', 'The food is missing.'));if(request.method==='DELETE'){await deletePersonalFood(env.DB,body.id);return Response.json({status:'ok'});}return Response.json({status:'ok',product:await savePersonalFood(env.DB,body)});}catch(error){return Response.json({message:error.message},{status:400});}
  }
  // The heart rate and calories of a window, before a typed-in workout is saved.
  if(url.pathname==='/app/api/workouts/manual/heart-rate'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    const [weight,profile]=await Promise.all([latestStoredWeight(env.DB,env.USER_ID).catch(()=>null),dashboardProfile(env).catch(()=>({}))]);
    const window={start:url.searchParams.get('start'),end:url.searchParams.get('end')};
    const [found,watch]=await Promise.all([heartRateWindow(env.DB,env.USER_ID,{...window,weightKg:weight?.value_numeric,profile}).catch(()=>null),watchWorkoutIn(env.DB,env.USER_ID,window).catch(()=>null)]);
    // The watch's record of that window: the app offers to pair with it.
    return Response.json({status:'ok',heartRate:found&&found.avgHr!=null?found:null,watch,weightKg:weight?.value_numeric??null,age:profile?.age??null,sex:profile?.sex||null},{headers:{'Cache-Control':'no-store'}});
  }
  if(url.pathname==='/app/api/workouts/manual'&&request.method==='POST'){
    if(!session.signedIn||request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const body=await request.json(),minutes=Number(body.minutes),name=String(body.name||'').trim().slice(0,180),date=String(body.date||''),completed=body.completed===true;
      if(!validTrainingDay(date)||!name||!Number.isFinite(minutes)||minutes<=0||minutes>1440||!MANUAL_SPORTS.includes(body.sport))throw new Error(L('Vyplň název, datum, sport a délku.', 'Fill in the name, date, sport and duration.'));
      if(completed&&date>localToday()||!completed&&date<localToday())throw new Error(L('Zkontroluj datum a zda je trénink dokončený.', 'Check the date and whether the workout is completed.'));
      if(!completed)assertTrainingAllowed(await getAthleteState(env.DB));
      // Plus → Log workout: ride, run, swim, gym and More (an Intervals.icu type
      // from GET /app/api/activity/types), which also sets how Apple Health and
      // Google Health get it (manualWorkoutType).
      const type=manualWorkoutType(body.sport,body.type);
      const requestId=/^[A-Za-z0-9_-]{10,80}$/.test(String(body.requestId||''))?String(body.requestId):crypto.randomUUID();
      // Done with a start time (Zapsat trénink): the heart rate of that window,
      // from the phone (Apple Health) or the Google Health samples kept here.
      const time=/^\d{2}:\d{2}$/.test(String(body.time||''))?String(body.time):'12:00';
      let heart=null;
      if(completed&&body.start&&body.end){
        const sent=[body.avgHr,body.maxHr,body.kcal].map(v=>Number.isFinite(Number(v))&&Number(v)>0?Math.round(Number(v)):null);
        heart=sent[0]!=null?{avgHr:sent[0],maxHr:sent[1],kcal:sent[2]}:null;
        if(!heart||heart.kcal==null){const [weight,profile]=await Promise.all([latestStoredWeight(env.DB,env.USER_ID).catch(()=>null),dashboardProfile(env).catch(()=>({}))]);const found=await heartRateWindow(env.DB,env.USER_ID,{start:body.start,end:body.end,weightKg:weight?.value_numeric,profile}).catch(()=>null);heart=heart?{...heart,kcal:heart.kcal??(found?.kcalSource==='energy'?found.kcal:heartRateKcal({avgHr:heart.avgHr,minutes,weightKg:weight?.value_numeric,age:profile?.age,sex:profile?.sex}))}:found?.avgHr!=null?found:null;}
      }
      const event={external_id:'manual:'+requestId,category:'WORKOUT',name,type,start_date_local:date+'T'+time+':00',moving_time:minutes*60,description:String(body.notes||'').slice(0,1000)};
      // Paired with the watch's record: the watch already put it in Apple or
      // Google Health (and on from there), so nothing more is sent.
      let pairedWith=null;
      if(completed&&body.pairWith&&body.start&&body.end){const watch=await watchWorkoutIn(env.DB,env.USER_ID,{start:body.start,end:body.end}).catch(()=>null);pairedWith=watch&&watch.source+':'+watch.id===String(body.pairWith)?String(body.pairWith):null;if(!pairedWith)throw new Error(L('Záznam z hodinek se nenašel.', 'The watch\'s record wasn\'t found.'));}
      const saved=await storeLocalEvent(env.DB,event);if(completed)await completeLocalWorkout(env.DB,saved.id,{minutes,rpe:body.rpe,notes:body.notes,avgHr:heart?.avgHr,maxHr:heart?.maxHr,kcal:heart?.kcal,pairedWith});
      if(!completed)return Response.json({status:'ok',eventId:'planned:'+saved.id,type,sync:await syncLocalWorkout(env,saved.id)});
      if(pairedWith)return Response.json({status:'ok',eventId:'planned:'+saved.id,type,sync:{status:'not_exported'},pairedWith,sends:[]});
      // Done: to every destination the user sends activities to (Synchronizace).
      const sent=await sendActivity(env,{key:'manual:'+saved.id,sport:body.sport,type,name,date,minutes,notes:body.notes,rpe:body.rpe,start:body.start},{googleToken}).catch(error=>{console.error('Activity send failed',error.message);return {key:'manual:'+saved.id,sends:[]};});
      return Response.json({status:'ok',eventId:'planned:'+saved.id,type,sync:{status:'not_exported'},activityKey:sent.key,sends:sent.sends});
    }catch(error){return Response.json({message:error.message},{status:400});}
  }
  {const r=await handleSyncApi(request,env,ctx,url,session,internalAuth);if(r!==undefined)return r;}
  if (url.pathname.startsWith("/app/api/admin/")) return handleAdminApi(request, env, url, session, ctx);
  // Connections are optional: without them the dashboard works from manual
  // entries (weight, food) and the profile; missingProviders drives the
  // connection prompt in the client.
  {const r=await handleGymToolsApi(request,env,ctx,url,session,internalAuth);if(r!==undefined)return r;}
  {const r=await handleWorkoutTemplatesApi(request,env,url,session,{todayVersion:(id,planned)=>coachTodayVersion(env,ctx,id,planned).catch(()=>null)});if(r!==undefined)return r;}
  if(url.pathname==='/app/api/sync/recent'&&request.method==='POST')return legacyHealthApi.fetch(new Request('https://internal/sync/google/recent',{method:'POST',headers:internalAuth}),env,ctx);
  // "Don't suggest rides" and Settings → Sports to suggest: one sport off or on (sport-choice.js).
  if(url.pathname==='/app/api/sports'&&request.method==='POST'){const body=await request.json().catch(()=>({}));if(!SPORT_KINDS.includes(body.sport)||typeof body.suggest!=='boolean')return Response.json({message:L('Neznámý sport.', 'Unknown sport.')},{status:400});return Response.json({status:'ok',...await saveSportChoice(env.DB,env.USER_ID,body.sport,body.suggest)},{headers:{'Cache-Control':'no-store'}});}
  if(url.pathname==='/app/api/profile'){await env.DB.prepare("CREATE TABLE IF NOT EXISTS dashboard_profile (user_id INTEGER NOT NULL,id INTEGER NOT NULL,profile_json TEXT NOT NULL,PRIMARY KEY (user_id,id))").run();if(request.method==='POST'){const sent=await request.json().catch(()=>({}));let profile=normalizeProfile(sent);
    // Without the saved profile this save could drop what the app doesn't send, the "I don't eat" list among it.
    const before=await env.DB.prepare('SELECT profile_json FROM dashboard_profile WHERE user_id=? AND id=1').bind(env.USER_ID).first().then(r=>r?JSON.parse(r.profile_json):{}).catch(()=>null);
    if(!before)return Response.json({message:L('Profil se teď nepodařilo uložit. Zkus to znovu.', "Your profile couldn't be saved. Try again.")},{status:503});
    profile=withBirthYear(profile,before);
    keepAvoid(profile,sent,before);
    // Mobility is edited through its own route, including on older clients.
    delete profile.mobility;
    if(before.mobilitySkip)profile.mobilitySkip=before.mobilitySkip;
    if(before.mobility)profile.mobility=mobilityPreferences(before.mobility);
    profile.otherSports=keptOtherSports(sent,before).filter(isOtherSport);
    // "Skip this week" has its own route (food-skip-week): the app's Settings never send it.
    if(!Object.hasOwn(sent||{},'deficitSkipWeek'))profile.deficitSkipWeek=normalizeProfile(before).deficitSkipWeek;
    // An app before per-alarm goals and alarms for other days (Wake up sheet) keeps the saved ones.
    for(const key of ['wakeGoal','wakeGoalWeekend','wakeAlarms'])if(!Object.hasOwn(sent||{},key))profile[key]=normalizeProfile(before)[key];
    // The main goal as a key (athlete-focus.js withGoalType): leaving Lose weight resets an unchanged losing calorie goal to maintain.
    profile=withGoalType(profile,before,sent?.goalType);
    // Custom macros, own protein and own nutrient targets are Aurin Pro (diet.js); checked only when one is set.
    if(profile.dietStyle==='custom'||profile.proteinPerKg!=null||Object.keys(profile.nutrientTargets).length){const pro=await subscriptionStatus(env).then(s=>s.plan==='ai').catch(()=>null);if(pro===false)profile=withoutProDiet(profile);else if(pro===null){const saved=await dashboardProfile(env).catch(()=>null);if(saved)profile={...profile,dietStyle:profile.dietStyle==='custom'&&saved.dietStyle!=='custom'?'balanced':profile.dietStyle,proteinPerKg:saved.proteinPerKg??null,nutrientTargets:saved.nutrientTargets||{}};}}if(profile.waterMode==='build'&&!profile.waterFrom)profile.waterFrom=localToday();await env.DB.prepare('INSERT INTO dashboard_profile(user_id,id,profile_json) VALUES(?,1,?) ON CONFLICT(user_id,id) DO UPDATE SET profile_json=excluded.profile_json').bind(env.USER_ID,JSON.stringify(profile)).run();if((profile.sportGoal&&profile.sportGoal!==before.sportGoal)||(profile.goalType&&profile.goalType!==goalTypeOf(before))||(profile.eventDate&&profile.eventDate!==before.eventDate))env.USAGE?.goalSaved();await shareSavedDiet(env,profile).catch(error=>console.error('Household diet sync failed',error.message));return Response.json({status:'ok',profile});}const r=await env.DB.prepare('SELECT profile_json FROM dashboard_profile WHERE user_id=? AND id=1').bind(env.USER_ID).first();const suggestions=await refreshSuggestions(env,{googleToken}).catch(error=>{console.error('Profile suggestions failed',error.message);return null;});const profile=r?withCurrentAge(JSON.parse(r.profile_json)):null;
    // What "auto" resolves to with the saved goal and race (Settings shows it next to "automaticky").
    if(suggestions)suggestions.autoMainSport=effectiveProfile({...(profile||{}),mainSport:'auto'},suggestions).mainSport;
    return Response.json({profile,suggestions:suggestions&&{...suggestions,triathlonSplit:await profileTriathlonSplit(env,profile,suggestions.trainingHistory).catch(()=>null)}});}
  {const r=await handleTrainingEditsApi(request,env,ctx,url,session,internalAuth);if(r!==undefined)return r;}
  // "Revize dne": the coach checks one planned day in the context of the week.
  if(url.pathname==='/app/api/coach/review'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    if(!env.OPENAI_API_KEY)return Response.json({status:'unavailable',message:L('AI teď není dostupná. Zkus to později.', 'AI isn\'t available right now. Try again later.')},{status:503});
    try{
      const body=await request.json().catch(()=>({})),date=/^\d{4}-\d{2}-\d{2}$/.test(String(body.date||''))?body.date:localToday();
      const [inputs,gym,prefs,feedback,notes,weekPlan]=await Promise.all([loadCoachInputs(env,ctx,internalAuth,date),readGymPlan(env.DB,date).catch(()=>null),getWeekPlan(env.DB,date).catch(()=>null),recentWorkoutFeedback(env.DB,shiftDate(date,-21)).catch(()=>[]),listReflections(env.DB,{limit:3}).catch(()=>[]),planForWeek(env,ctx,mondayOfDate(date)).catch(()=>({}))]);
      const gymRows=gym?.stored?parseStrengthPlan(gym.values).rows||[]:[];
      // The recovery model's readiness of the reviewed day, or today's for a day ahead (the inputs are already loaded and cached).
      const readinessDate=date<localToday()?date:localToday();
      const readiness=dayReadiness({date:readinessDate,fitness:inputs.fitness,health:inputs.health,profile:inputs.profile,checkin:readinessDate===date?inputs.checkin:await readinessCheckin(env.DB,readinessDate).catch(()=>null)});
      const input=buildReviewInput({date,today:localToday(),week:inputs.week,fitness:inputs.fitness,health:inputs.health,gymRows,roles:prefs?planWeekRoles(prefs.days,{...weekPlan.roles,...roleTime(prefs,mondayOfDate(date))}):[],feedback,coachNotes:notes.map(r=>({date:r.date,text:r.text})),readiness});
      const state=await getAthleteState(env.DB);Object.assign(input,{athleteState:state.status,statusNote:state.note,preferenceMemory:usedMemories(state),availability:availabilityOn(prefs,date),...(inputs.cycle?{cycle:inputs.cycle}:{}),...(inputs.upcomingTest?{upcomingTest:inputs.upcomingTest}:{})});
      const reviews=[await reviewDay(env,input,null,inputs.focus).catch(error=>({model:lightModel(env),error:error.message}))];
      return Response.json({status:'ok',date,reviews},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({status:'error',message:error.message},{status:500})}
  }
  if(url.pathname==='/app/api/night'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    const date=/^\d{4}-\d{2}-\d{2}$/.test(String(url.searchParams.get('date')||''))?url.searchParams.get('date'):localToday();
    try{return Response.json(await nightDetail(env.DB,{date}),{headers:{'Cache-Control':'no-store'}});}
    catch(error){return Response.json({status:'error',message:error.message},{status:500});}
  }
  // Recovery sessions (stretching, sauna) the athlete adds to a day from the
  // coach's note or from Today's "Regenerace na dnes" (done: true saves it as done).
  if(url.pathname==='/app/api/recovery'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    const day=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))&&!Number.isNaN(Date.parse(v+'T12:00:00Z'));
    try{
      if(url.searchParams.has('preferences') && ['GET','PUT'].includes(request.method)){
        if(request.method==='PUT'){
          if(request.headers.get('Origin')!==url.origin)return Response.json({message:'Invalid origin'},{status:403});
          const input=await request.json().catch(()=>null);
          if(input?.skip===localToday()){
            await env.DB.prepare("UPDATE dashboard_profile SET profile_json=json_set(profile_json,'$.mobilitySkip',?) WHERE user_id=? AND id=1").bind(input.skip,env.USER_ID).run();
            return Response.json({status:'ok'});
          }
          const prefs=mobilityPreferences(input);
          if(!input||prefs.mode!==input.mode||prefs.minutes!==input.minutes||!Array.isArray(input.days)||prefs.days.length!==input.days.length)
            return Response.json({message:L('Zkontroluj dny a délku mobility.','Check your days and mobility duration.')},{status:400});
          await env.DB.prepare("UPDATE dashboard_profile SET profile_json=json_set(profile_json,'$.mobility',json(?)) WHERE user_id=? AND id=1").bind(JSON.stringify(prefs),env.USER_ID).run();
        }
        const row=await env.DB.prepare("SELECT profile_json FROM dashboard_profile WHERE user_id=? AND id=1").bind(env.USER_ID).first();
        if(!row)return Response.json({message:L('Nejdřív dokonči nastavení profilu.','Finish setting up your profile first.')},{status:409});
        return Response.json(mobilityPreferences(JSON.parse(row.profile_json).mobility),{headers:{'Cache-Control':'no-store'}});
      }
      if(request.method==='GET' && url.searchParams.has('mobility')){
        const area=url.searchParams.get('mobility'),minutes=Number(url.searchParams.get('minutes'));
        if(!['full','upper','lower','back'].includes(area)||![5,10,15,20,30].includes(minutes))return Response.json({message:'Invalid mobility options'},{status:400});
        const routine=describeRecovery(mobilityPlan(area,minutes));
        return Response.json({kind:'mobility',title:routine.title,routine},{headers:{'Cache-Control':'no-store'}});
      }
      if(request.method==='GET'){const from=day(url.searchParams.get('from'))?url.searchParams.get('from'):shiftDate(localToday(),-7),to=day(url.searchParams.get('to'))?url.searchParams.get('to'):shiftDate(localToday(),14);
        return Response.json({status:'ok',sessions:await listRecovery(env.DB,{from,to})},{headers:{'Cache-Control':'no-store'}});}
      if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
      const body=await request.json().catch(()=>({}));
      if(request.method==='POST'){
        if(!day(body.date)||body.date<shiftDate(localToday(),-1)||body.date>shiftDate(localToday(),14))return Response.json({message:L('Vyber den od včerejška do dvou týdnů dopředu.', 'Choose a day from yesterday up to two weeks ahead.')},{status:400});
        if(body.kind==='mobility'){
          const {area,minutes,token}=body;
          if(!['full','upper','lower','back'].includes(area)||![5,10,15,20,30].includes(minutes)||!/^[-a-zA-Z0-9]{8,64}$/.test(String(token||'')))return Response.json({message:'Invalid mobility options'},{status:400});
          const mobility=mobilityPlan(area,minutes);
          const session=await addRecovery(env.DB,{date:body.date,mobility,token,done:body.done===true,source:body.done===true?'manual':'schedule'});
          return Response.json({status:'ok',session},{headers:{'Cache-Control':'no-store'}});
        }
        const sport=['ride','run','swim','gym'].includes(body.sport)?body.sport:null,kind=body.kind==='sauna'?'sauna':'stretch';
        return Response.json({status:'ok',session:await addRecovery(env.DB,{date:body.date,sport,kind,done:body.done===true,focus:String(body.focus||'').slice(0,200),note:String(body.note||'').slice(0,1000)})},{headers:{'Cache-Control':'no-store'}});
      }
      const id=Number(body.id);if(!Number.isInteger(id)||id<1)return Response.json({message:L('Chybí záznam.', 'The entry is missing.')},{status:400});
      if(request.method==='PATCH'){await updateRecovery(env.DB,id,{done:Boolean(body.done)});return Response.json({status:'ok'});}
      if(request.method==='DELETE'){await updateRecovery(env.DB,id,{remove:true});return Response.json({status:'ok'});}
    }catch(error){return Response.json({status:'error',message:error.message},{status:500})}
  }
  // The coach's notes: listed per day; a POST asks for a note on a day now.
  if(url.pathname==='/app/api/coach/reflections'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    const validDay=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))&&String(v)<=localToday();
    try{
      if(request.method==='GET'){const date=url.searchParams.get('date');
        // A day ahead has no notes yet; only a missing date lists the latest ones.
        if(date&&!validDay(date))return Response.json({status:'ok',reflections:[]},{headers:{'Cache-Control':'no-store'}});
        return Response.json({status:'ok',reflections:await listReflections(env.DB,{date:date||null,limit:10})},{headers:{'Cache-Control':'no-store'}});}
      if(request.method==='POST'){
        if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
        const body=await request.json().catch(()=>({})),date=validDay(body.date)?body.date:localToday();
        const notes=typeof body.notes==='string'&&body.notes.trim()?body.notes.trim().slice(0,1000):null,rpe=Number.isFinite(Number(body.rpe))&&Number(body.rpe)>=1&&Number(body.rpe)<=10?Number(body.rpe):null;
        // Without AI access (consent, subscription) the note is the rule-based one, never sent to OpenAI.
        const aiAllowed=(await subscriptionStatus(env).catch(()=>({aiAccess:false}))).aiAccess;
        const ruleEnv={...env};if(!aiAllowed)delete ruleEnv.OPENAI_API_KEY;
        const reflection=await createReflection(ruleEnv,{date,workoutId:sessionNote(body.sessionId),rpe,notes},day=>reflectionData(env,ctx,internalAuth,day));
        return Response.json({status:'ok',reflection},{headers:{'Cache-Control':'no-store'}});
      }
    }catch(error){return Response.json({status:'error',message:error.message},{status:500})}
  }
  // Does the recovery index track how training goes for this athlete?
  // (src/recovery-validation.js, docs/methodology.md)
  if(url.pathname==='/app/api/recovery-validation'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.','Sign in to the app.')},{status:401});
    try{
      const today=localToday(),days=Math.max(30,Math.min(120,Number(url.searchParams.get('days')||120))),from=shiftDate(today,-days);
      const internal=path=>handleDashboardApi(new Request('https://internal'+path),env,ctx,new URL('https://internal'+path));
      const [fitness,sleep]=await Promise.all([
        internal('/app/api/fitness?days=180').then(r=>r.json()).catch(()=>({})),
        app.fetch(new Request('https://internal/health/sleep?start='+from+'&end='+shiftDate(today,1),{headers:internalAuth}),env,ctx).then(r=>r.json()).catch(()=>({})).then(d=>intervalsSleep(env,ctx,d,from,shiftDate(today,1)))
      ]);
      return Response.json(await loadRecoveryValidation(env.DB,{today,days,intervalsWellness:fitness.wellness||[],sleepSessions:sleep.sessions||[]}),{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({status:'error',message:error.message},{status:500})}
  }
  if(url.pathname==='/app/api/fitness-insights'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    try{
      // Beside the records: race times from the threshold pace and efforts from FTP (race-estimate.js).
      const [insights,thresholds,weight]=await Promise.all([loadFitnessInsights(env.DB,localToday()),cached(env,ctx,'thresholds',()=>athleteThresholds(env)).catch(()=>({})),latestStoredWeight(env.DB,env.USER_ID).catch(()=>null)]);
      const kg=weightKg(weight),ftp=Number(thresholds.ftp)||null,ride=rideEstimates(ftp,kg);
      if(ride)ride.races=[['tt',40],['granfondo',160]].map(([kind,km])=>rideRace(kind,km,{ftp,weight:kg}));
      // Plavání: the best 100, 200 and 400 m of the year (Intervals.icu pace curve), one read a day, only after a swim.
      const swim=insights.records?.cardio?.longestSwim?await cached(env,ctx,'curves:swim:'+localToday(),()=>swimBests(env,intervalsAuthorization(env.INTERVALS_API_KEY))).catch(()=>null):null;
      return Response.json({...insights,estimates:{run:runEstimates(thresholds.runThresholdPace),ride,...(swim?{swim:{best:swim}}:{})}},{headers:{'Cache-Control':'no-store'}});
    }
    catch(error){return Response.json({status:'error',message:error.message},{status:500})}
  }
  // Trénink → Svaly: how tired each muscle is and when it is rested (src/muscle-fatigue.js).
  // Svaly → one muscle: strength over 8 weeks and how often (src/muscle-detail.js).
  if(url.pathname==='/app/api/muscles/detail'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    try{const r=await loadMuscleDetail(env.DB,url.searchParams.get('id')||'');return Response.json(r,{status:r.status==='ok'?200:400,headers:{'Cache-Control':'no-store'}});}
    catch(error){return Response.json({status:'error',message:error.message},{status:500})}
  }
  // Svaly's 3D figure, the file the app keeps (src/muscle-model.js).
  if(url.pathname==='/app/api/muscles/model'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    return muscleModelResponse(env,request,url.searchParams.get('v')||'');
  }
  if(url.pathname==='/app/api/muscles'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    try{return Response.json(await loadMuscleFatigue(env.DB),{headers:{'Cache-Control':'no-store'}});}
    catch(error){return Response.json({status:'error',message:error.message},{status:500})}
  }
  if(url.pathname==='/app/api/week-plan'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    try{
      let prefs;
      const start=url.searchParams.get('start');
      if(start&&!validTrainingDay(start))throw new Error(L('Neplatné datum týdne.', 'Invalid week date.'));
      if(request.method==='POST'){if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});const body=await request.json();
        // An app that does not send other sports (builds before them) keeps the saved ones.
        if(body&&typeof body==='object'&&body.events===undefined)body.events=(await getWeekPlan(env.DB,start,{calendar:false})).events;
        prefs=await saveWeekPlan(env.DB,body,start);}
      else if(request.method==='DELETE'){if(!start)throw new Error(L('Vyber týden.', 'Choose a week.'));if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});prefs=await resetWeekPlan(env.DB,start);}
      else if(request.method==='GET')prefs=await getWeekPlan(env.DB,start);
      else return Response.json({message:'Method not allowed'},{status:405});
      // A saved week answers as it reads, capped by the calendar.
      if(request.method==='POST'&&start)prefs=await getWeekPlan(env.DB,start);
      const monday=start?mondayOfDate(start):mondayOfDate(localToday());
      const targets=await computeWeekTargets(env,ctx,monday,prefs).catch(error=>({status:'error',message:error.message,items:[]}));
      // The stated weekly hours (the profile) only while the history gives no estimate.
      const recent=await planningHistory(env,localToday(),21);let historyEstimate=activityHistoryEstimate(recent,localToday());
      if(historyEstimate.status!=='ready')historyEstimate=activityHistoryEstimate(recent,localToday(),normalizeFocus(await loadEffectiveProfile(env.DB,env.USER_ID).catch(()=>null)||{}).weeklyHours);
      return Response.json({status:'ok',prefs,roles:planWeekRoles(prefs.days,{...(await planForWeek(env,ctx,monday)).roles,...roleTime(prefs,monday)}),start:monday,targets,historyEstimate,sports:await suggestedSports(env.DB,env.USER_ID)},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({status:'error',message:error.message},{status:400})}
  }
  // Free time from the iPhone calendar (calendar-free.js): POST {days:[{date,minutes}]}
  // with only the minutes per day, DELETE when "Číst kalendář" is turned off.
  if(url.pathname==='/app/api/calendar-free'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      if(request.method==='POST'){const body=await request.json().catch(()=>({}));const {days,changed}=await saveCalendarFree(env.DB,body.days,localToday());return Response.json({status:'ok',days},{headers:{'Cache-Control':'no-store',...(changed?{}:{[UNCHANGED_HEADER]:'1'})}});}
      if(request.method==='DELETE'){await clearCalendarFree(env.DB);return Response.json({status:'ok'},{headers:{'Cache-Control':'no-store'}});}
      return Response.json({message:'Method not allowed'},{status:405});
    }catch(error){return Response.json({status:'error',message:error.message},{status:400})}
  }
  // Training plans (training-plans.js): the plans to choose from, the active
  // one with how much of each past week was done, and a finished plan's result.
  // POST {action:'start',templateId,startDate?,days?,raceDate?,raceKm?}, {action:'stop'},
  // {action:'edit',date,op,to?,minutes?}, {action:'weekDays',days}, {action:'reschedule',startDate},
  // {action:'close',id} (the result seen), {action:'proposal'|'undo'},
  // {action:'target',targetSeconds} (a running race's goal time; start takes targetSeconds too).
  if(url.pathname==='/app/api/plans'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    try{
      const today=localToday();let started=null,calendarFailed=0;
      if(request.method==='POST'){
        if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
        const body=await request.json().catch(()=>({}));
        const current=async()=>{const plan=(await syncedPlans(env,today)).active;if(!plan)throw new Error(L('Nemáš aktivní plán.', 'You have no active plan.'));return plan;};
        if(body.action==='stop'){
          await stopPlan(env.DB,{gym:body.sport==='gym'});
          // The own long day belonged to the plan that ended.
          if(body.sport!=='gym'){const prefs=await getWeekPlan(env.DB);if(Number.isInteger(prefs.longDay))await saveWeekPlan(env.DB,{...prefs,longDay:null});}
        }
        // The answer to the plan's proposal (planProposal), and undoing it.
        else if(body.action==='proposal'||body.action==='undo'){
          // Today and the next 13 days: what a change or its Undo can touch,
          // a move into next week or an earlier edit's other day included;
          // only a day whose plan session really changed is touched (syncPlanEvents).
          // Read before the plan, since reading the week may save the plan's weekly check.
          const changed=planDaysAhead(today);
          const before=await planSessionsOn(env,ctx,changed);
          const plan=await current();
          if(body.action==='undo')await savePlanState(env.DB,planUndo(plan));
          else{
            const proposal=plan.proposal||(await planProposal(env,ctx))?.raw;
            if(!proposal)throw new Error(L('Plán se mezitím změnil.', 'The plan changed in the meantime.'));
            const choice=String(body.choice||'keep');
            // The answer belongs to the card it was given on: another type of
            // proposal pending now, or a choice that card didn't offer, changes
            // nothing (a "lighter" sent to "Ease off today" moved the plan's start;
            // training review 2026-12-18, point 10). An older app sends no type.
            const shown=proposalView(proposal,plan,today);
            // The app's day picker sends "move" with the day for a card that offered "pick".
            const offered=(shown?.options||[]).map(o=>o.id);
            if((body.type!=null&&String(body.type)!==shown?.type)||!['keep',...offered,...(offered.includes('pick')?['move']:[])].includes(choice))
              return Response.json({message:L('Plán se mezitím změnil.', 'The plan changed in the meantime.')},{status:409});
            await savePlanState(env.DB,planChoice(plan,proposal,choice==='pick'?'move':choice,{today,date:body.date?String(body.date):null,left:proposal.type==='week'&&choice==='repeat'||proposal.type==='return'&&choice==='shift'||proposal.type==='race'&&choice==='ok'?await relaid(env,ctx,plan,today):null}));
          }
          await bumpCacheVersion(env.DB);
          calendarFailed=await syncPlanEvents(env,ctx,plan,changed,before);
        }
        else if(body.action==='edit'){
          const changed=planDaysAhead(today);
          const before=await planSessionsOn(env,ctx,changed);
          const plan=await current();
          await savePlanState(env.DB,planEdit(plan,{date:String(body.date||''),op:String(body.op||''),to:body.to?String(body.to):null,minutes:body.minutes},today));
          await bumpCacheVersion(env.DB);
          calendarFailed=await syncPlanEvents(env,ctx,plan,changed,before);
        }
        else if(body.action==='weekDays')await savePlanState(env.DB,planWeekDays(await current(),mondayOfDate(today),body.days==null?null:body.days));
        else if(body.action==='reschedule'){
          const plan=await current(),template=getTemplate(plan.templateId);
          if(template.race)throw new Error(L('Plán k závodu se řídí datem závodu.', 'A race plan follows the race date.'));
          const when=planStart(template,{today,startDate:String(body.startDate||'')});
          await savePlanState(env.DB,{...plan,startDate:when.startDate,firstDay:when.firstDay||null,left:leftAtStart(when,today),edits:null,weekDays:null,moves:null,lightWeeks:null,shiftedWeeks:null,proposal:null,undo:null,reviewed:null});
        }
        else if(body.action==='close')await closePlanResult(env.DB,body.id);
        // A running race plan's goal time (seconds, or null to follow the estimate).
        else if(body.action==='target'){
          const plan=await current(),template=getTemplate(plan.templateId);
          if(template.sport!=='run'||!template.race)throw new Error(L('Cílový čas má jen běžecký plán se závodem.', 'Only a running race plan has a goal time.'));
          const t=body.targetSeconds==null?null:Math.round(Number(body.targetSeconds));
          if(t!=null&&!(t>=600&&t<=86400))throw new Error(L('Zadej cílový čas.', 'Enter a goal time.'));
          await savePlanState(env.DB,{...plan,target:t});
        }
        // Keep the goal the realistic goal would replace: not offered again for it (goalCheck).
        else if(body.action==='goalKeep'){const plan=await current();await savePlanState(env.DB,{...plan,goalKept:plan.target??null});}
        // The free time by weekday (the usual week), with shift work week B and
        // whether this week is week B. Every plan and the week planner use it.
        else if(body.action==='freeTime'){
          const prefs=await getWeekPlan(env.DB),a=minutesList(body.availability),b=body.availabilityB==null?null:minutesList(body.availabilityB);
          const monday=mondayOfDate(today),alternate=b?(body.thisWeekB===true?shiftDate(monday,-7):monday):null;
          await saveWeekPlan(env.DB,{...prefs,availability:withMinutes(prefs.availability,a),availabilityMode:'manual',...(b?{alternate,availabilityB:withMinutes(prefs.availabilityB||prefs.availability,b)}:{alternate:null,availabilityB:null})});
        }
        // The time of this week only ("Time this week"); null goes back to the usual week.
        else if(body.action==='weekTime'){
          const week=await getWeekPlan(env.DB,today,{calendar:false}),usual=usualFor(await getWeekPlan(env.DB),today);
          await saveWeekPlan(env.DB,{...week,availability:body.minutes==null?usual.availability:withMinutes(week.availability,minutesList(body.minutes))},today);
        }
        // The plan's days ("Days and time"): the sport on the chosen weekdays of
        // the usual week, from this week or from the next one (this week then
        // keeps its days), with the time by weekday when sent along.
        else if(body.action==='days'){
          const gym=body.sport==='gym',plan=gym?(await syncedPlans(env,today)).gym:await current();
          if(!plan)throw new Error(L('Nemáš aktivní plán.', 'You have no active plan.'));
          const chosen=chosenDays(body.days);if(!chosen)throw new Error(L('Vyber aspoň jeden den.', 'Pick at least one day.'));
          const template=getTemplate(plan.templateId),range=template.sport==='gym'?[2,7]:template.days;
          if(chosen.length<range[0]||chosen.length>range[1])throw new Error(L(`Tento plán má ${range[0]}–${range[1]} dní týdně.`, `This plan has ${range[0]}–${range[1]} days a week.`));
          const prefs=await getWeekPlan(env.DB),week=body.from==='next'?await getWeekPlan(env.DB,today,{calendar:false}):null;
          const usual=planOnDays(prefs,template,plan,chosen);
          // From this week: what is left of it goes to the days from today on.
          const same=chosen.join()===sportDays((await getWeekPlan(env.DB,today,{calendar:false})).days,gym?'gym':plan).join();
          // longDay: the long ride's or run's day (0–6), null for the day with the most free time.
          const longDay=body.longDay===undefined||!['ride','run'].includes(template.sport)?prefs.longDay:Number.isInteger(body.longDay)&&chosen.includes(body.longDay)?body.longDay:null;
          const left=week||(same&&longDay===prefs.longDay&&!body.availability)?null:await relaid(env,ctx,plan,today);
          await saveWeekPlan(env.DB,{...prefs,days:usual.days,longDay,...(body.availability?{availability:withMinutes(prefs.availability,minutesList(body.availability)),availabilityMode:'manual'}:{})});
          if(week)await saveWeekPlan(env.DB,week,today);
          // From this week: a week changed on its own (its days, its time) takes the new days too.
          else{const own=await getWeekPlan(env.DB,today,{calendar:false});if(own.source==='week')await saveWeekPlan(env.DB,{...own,days:planOnDays(own,template,plan,chosen).days,longDay},today);}
          const perWeek=template.sport==='gym'&&plan.perWeek&&plan.perWeek!==chosen.length;
          // An earlier Undo would bring back the week before this change, so it goes.
          if(perWeek||left)await savePlanState(env.DB,{...withLeft(plan,left),...(left?{undo:null}:{}),...(perWeek?{perWeek:chosen.length}:{})});
        }
        // A gym plan's sessions a week (2–7): gym days added or left out to match.
        else if(body.action==='perWeek'){
          const plan=(await syncedPlans(env,today)).gym;if(!plan)throw new Error(L('Nemáš aktivní plán posilovny.', 'You have no active gym plan.'));
          const n=Math.round(Number(body.perWeek));if(!(n>=2&&n<=7))throw new Error(L('Vyber 2–7 tréninků týdně.', 'Pick 2–7 sessions a week.'));
          const prefs=await getWeekPlan(env.DB),need=planDays(getTemplate(plan.templateId),prefs,n),left=await relaid(env,ctx,plan,today);
          if(need.added.length||need.removed.length)await saveWeekPlan(env.DB,{...prefs,days:need.days});
          await savePlanState(env.DB,{...withLeft(plan,left),...(left?{undo:null}:{}),perWeek:n});
        }
        // A multisport plan without a race: other sports from now on; days for a new sport come from the free time.
        else if(body.action==='sports'){
          const plan=await current(),template=getTemplate(plan.templateId),sports=chosenSports(body.sports);
          if(!template?.choose)throw new Error(L('Sporty tohoto plánu dává závod.', "This plan's sports come from its race."));
          if(!sports)throw new Error(L('Vyber dva nebo tři sporty.', 'Pick two or three sports.'));
          // The plan's days stay; the picked sports are spread over them again (a dropped sport's days go to the others).
          const prefs=await getWeekPlan(env.DB),onDays=sportDays(prefs.days,plan),left=await relaid(env,ctx,plan,today);
          await saveWeekPlan(env.DB,{...prefs,days:planOnDays(prefs,template,{...plan,sports},onDays.length?onDays:null).days});
          const own=await getWeekPlan(env.DB,today,{calendar:false});
          if(own.source==='week'){const days=sportDays(own.days,plan);await saveWeekPlan(env.DB,{...own,days:planOnDays(own,template,{...plan,sports},days.length?days:null).days},today);}
          await savePlanState(env.DB,{...withLeft(plan,left),...(left?{undo:null}:{}),sports});
        }
        else if(body.action==='start'){
          const template=getTemplate(String(body.templateId||''));
          if(!template)throw new Error(L('Neznámý plán.', 'Unknown plan.'));
          await assertPlanAccess(env,template);
          const when=planStart(template,{today,raceDate:body.raceDate?String(body.raceDate):null,startDate:!template.race&&body.startDate?String(body.startDate):null});
          // The days the athlete chose for the sport, or (too few days in the usual week) the freest days added.
          const prefs=await getWeekPlan(env.DB),chosen=chosenDays(body.days);
          // count: the sessions a week chosen (rides, runs; gym 2–7).
          const perWeek=template.sport==='gym'&&Number(body.perWeek)>=2&&Number(body.perWeek)<=7?Math.round(Number(body.perWeek)):null;
          const count=perWeek||(Number(body.count)>0?Number(body.count):null);
          // A multisport plan without a race: the two or three sports the athlete picked.
          const sports=template.choose?planSports({template,sports:body.sports}):null;
          const mine={template,sports};
          const need=chosen&&template.sport!=='triathlon'?withSportDays(prefs,template.sport,chosen):planDays(template,prefs,template.sport==='triathlon'?null:count,sports);
          // A new ride or run plan starts without an earlier plan's own long day.
          const dropLong=template.sport!=='gym'&&Number.isInteger(prefs.longDay);
          if(need.added.length||need.removed?.length||(chosen&&template.sport!=='triathlon')||dropLong)await saveWeekPlan(env.DB,{...prefs,days:need.days,...(dropLong?{longDay:null}:{})});
          // What the result compares with at the end: FTP, fitness and the estimate now.
          const [thresholds,ctl]=await Promise.all([cached(env,ctx,'thresholds',()=>athleteThresholds(env)).catch(()=>({})),currentCtl(env,ctx)]);
          const estimate=planPreview(template,{ctl,days:sportDays(need.days,mine),firstDay:when.firstDay,left:leftAtStart(when,today),startDate:when.startDate,...planTimeOf(prefs),perWeek,sports});
          // A running race: the goal time (10 minutes to a day) and the estimate it started from.
          const km=template.race?(template.race.options?.includes(Number(body.raceKm))?Number(body.raceKm):template.race.km):null;
          const target=template.sport==='run'&&km&&Number(body.targetSeconds)>=600&&Number(body.targetSeconds)<=86400?Math.round(Number(body.targetSeconds)):null;
          const raceEstimate=template.sport==='run'&&km?runRaceSeconds(km,thresholds.runThresholdPace):null;
          await startPlan(env.DB,{templateId:template.id,startDate:when.startDate,raceDate:when.raceDate,raceKm:body.raceKm,state:{firstDay:when.firstDay||null,left:leftAtStart(when,today),target,perWeek,...(sports?{sports}:{}),start:{ftp:Number(thresholds.ftp)||null,...(template.sport==='swim'&&Number(thresholds.swimCss)>0?{css:Math.round(Number(thresholds.swimCss))}:{}),ctl:ctl??null,sessions:estimate.totals.sessions,minutes:estimate.totals.minutes,...(raceEstimate?{estimate:raceEstimate}:{})}}});
          started={firstWeek:when.firstWeek,addedDays:chosen&&template.sport!=='triathlon'?[]:need.added};
        }
        else throw new Error(L('Neznámá akce.', 'Unknown action.'));
      }
      else if(request.method!=='GET')return Response.json({message:'Method not allowed'},{status:405});
      const {active,gym}=await syncedPlans(env,today);
      let summary=active?planSummary(active,today):null,gymSummary=gym?planSummary(gym,today):null,finished=null,finishedGym=null;
      // The plan's own proposal (a lighter week sooner, a level up): its card on the plan's screen too.
      if(summary&&['lighter','harder','back','race','hold'].includes(active.proposal?.type))summary.proposal=proposalView(active.proposal,active,today);
      if(summary?.started){
        const prefs=await getWeekPlan(env.DB).catch(()=>({}));
        summary.completion=planCompletion(active,{days:sportDays(prefs.days,active),doneDates:await planSportDates(env,active,active.startDate,mondayOfDate(today)).catch(()=>[]),today});
      }
      if(gymSummary?.started){
        const prefs=await getWeekPlan(env.DB).catch(()=>({}));
        const rows=await env.DB.prepare("SELECT DISTINCT substr(workout_date,1,10) AS d FROM strength_sets WHERE user_id=? AND completed=1 AND workout_date>=? AND workout_date<?").bind(env.USER_ID,gym.startDate,mondayOfDate(today)).all().then(r=>r.results||[]).catch(()=>[]);
        gymSummary.completion=planCompletion(gym,{days:sportDays(prefs.days,'gym'),doneDates:rows.map(r=>r.d),today});
      }
      // The race: the estimate and goal of a running race, a cycling race's power and time.
      const template=active&&getTemplate(active.templateId);
      if(summary&&template?.race){
        const [thresholds,weight]=await Promise.all([cached(env,ctx,'thresholds',()=>athleteThresholds(env)).catch(()=>({})),['ride','triathlon'].includes(template.sport)?latestStoredWeight(env.DB,env.USER_ID).catch(()=>null):null]);
        summary.race=raceInfo(template,active.raceKm||template.race.km,{thresholds,weight:weightKg(weight),target:active.target,estimateStart:active.start?.estimate,weeks:template.weeks.length-Math.max(0,summary.week-1)});
        // A running race: the goal checked every Monday, the paces and a realistic goal when it is out of reach (goalCheck).
        if(summary.race&&template.sport==='run'&&summary.started){
          const km=summary.race.km,weekOf=d=>Math.floor((Date.parse(d+'T12:00:00Z')-Date.parse(active.startDate+'T12:00:00Z'))/604800000)+1;
          const history=[...(active.start?.estimate?[{week:1,seconds:active.start.estimate}]:[]),...Object.entries(active.estimates||{}).sort(([a],[b])=>a.localeCompare(b)).map(([d,seconds])=>({week:weekOf(d),seconds})).filter(x=>x.week>1)];
          const weeksLeft=Math.max(0,Math.ceil((Date.parse(active.raceDate+'T12:00:00Z')-Date.parse(today+'T12:00:00Z'))/604800000));
          const check=goalCheck({km,target:active.target,estimate:summary.race.estimate,estimateStart:active.start?.estimate,history,weeksDone:Math.max(0,summary.week-1),weeksLeft,thresholdPace:thresholds.runThresholdPace,thresholdBefore:active.threshold?.before,kept:active.goalKept??null});
          if(check)summary.race={...summary.race,...check,weeksLeft,checked:active.threshold?.at||active.trendChecked||null};
        }
      }
      if(!active)finished=await planResult(env,ctx,today).catch(error=>{console.error('Plan result failed',error.message);return null;});
      if(!gym)finishedGym=await gymPlanResult(env,today).catch(error=>{console.error('Gym plan result failed',error.message);return null;});
      // Without Pro (once payments are on) every plan but the starter ones is locked.
      const unlocked=await plansUnlocked(env);
      const templates=planTemplates().map(t=>({...templateSummary(t),...(!unlocked&&!FREE_PLANS.has(t.id)?{locked:true}:{})}));
      return Response.json({status:'ok',templates,active:summary,activeGym:gymSummary,...(finished?{finished}:{}),...(finishedGym?{finishedGym}:{}),...(started?{started}:{}),...(calendarFailed?{message:L('Plán je změněný, ale v kalendáři zůstal starý trénink. Zkus to za chvíli znovu.','The plan is changed, but the calendar still has the old session. Try again in a moment.')}:{})},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({status:'error',message:error.message},{status:error.status||400})}
  }
  // What a plan will look like before it starts: its weeks with sessions and
  // time, and the totals (training-plans.js planPreview).
  // GET ?templateId=&startDate=&days=1,3,5,6&raceDate=&raceKm=&targetSeconds=
  if(url.pathname==='/app/api/plans/preview'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    try{
      const today=localToday(),raceDate=url.searchParams.get('raceDate'),startDate=url.searchParams.get('startDate');
      // ?active=1: the running plan's weeks (its start, its days).
      const plans=await syncedPlans(env,today).catch(()=>({})),running=url.searchParams.get('active')==='1'?plans.active:null;
      const template=getTemplate(running?running.templateId:String(url.searchParams.get('templateId')||''));
      if(!template)throw new Error(L('Neznámý plán.', 'Unknown plan.'));
      const when=running?{startDate:running.startDate,firstDay:running.firstDay||null,firstWeek:1,raceDate:running.raceDate}:planStart(template,{today,raceDate:template.race&&raceDate?raceDate:null,startDate:!template.race&&startDate?startDate:null});
      const prefs=await getWeekPlan(env.DB),chosen=chosenDays(url.searchParams.get('days')?.split(','));
      // ?count=: rides or runs a week; ?perWeek=: gym sessions a week (2–7).
      // Only the same plan, already running, brings its own number of sessions.
      const gymPlan=template.sport==='gym'?(running||plans.gym):null;
      const perWeek=template.sport==='gym'?(Number(url.searchParams.get('perWeek'))||(gymPlan?.templateId===template.id?gymPlan.perWeek:null)||null):null;
      // ?sports=ride,swim: a multisport plan's picked sports (the running plan's own with ?active=1).
      const sports=template.choose?planSports({template,sports:running?running.sports:url.searchParams.get('sports')?.split(',')}):null,mine={template,sports};
      const own=template.sport!=='triathlon'&&chosen,need=own?{days:null,added:[]}:planDays(template,prefs,template.sport==='triathlon'?null:perWeek||Number(url.searchParams.get('count'))||null,sports);
      const days=own||sportDays(need.days,mine);
      const preview=planPreview(template,{ctl:await currentCtl(env,ctx),days,firstDay:when.firstDay,left:running?running.left:leftAtStart(when,today),startDate:when.startDate,...planTimeOf(prefs),perWeek,sports});
      if(sports)preview.sports=sports;
      // Days the plan adds to the usual week (shown dashed) and the other plan
      // that shares the free time (a gym plan next to a ride or run plan).
      const other=template.sport==='gym'?plans.active:plans.gym;
      const otherTemplate=other&&getTemplate(other.templateId);
      preview.added=need.added||[];
      // The long ride's or run's day: the athlete's own, or the one the plan picks from the free time.
      // The whole usual week with the plan's days, as planWeekRoles sees it (gym and other sports too), the plan's sport leading.
      if(['ride','run'].includes(template.sport)){const week=usualFor(prefs,today),planned=withSportDays(week,template.sport,days).days;
        const longOf=time=>{const i=planWeekRoles(planned,{...time,mainSport:template.sport}).findIndex(d=>d.items.some(x=>x.role==='long'));return i>=0?i:null;};
        const day=longOf(roleTime(week));preview.long={day,auto:longOf({minutes:freeMinutes(week)}),own:day!=null&&day===week.longDay};}
      if(otherTemplate&&other.templateId!==template.id)preview.other={name:otherTemplate.name,sport:otherTemplate.sport,days:sportDays(prefs.days,other)};
      // A race plan: the race's estimate (a running race) or power and time (a cycling race) for ?raceKm=.
      let race=null;
      if(template.race){
        const km=template.race.options?.includes(Number(url.searchParams.get('raceKm')))?Number(url.searchParams.get('raceKm')):running?.raceKm||template.race.km;
        const [thresholds,weight]=await Promise.all([cached(env,ctx,'thresholds',()=>athleteThresholds(env)).catch(()=>({})),['ride','triathlon'].includes(template.sport)?latestStoredWeight(env.DB,env.USER_ID).catch(()=>null):null]);
        const target=Number(url.searchParams.get('targetSeconds'))>0?Number(url.searchParams.get('targetSeconds')):running?.target??null;
        race=raceInfo(template,km,{thresholds,weight:weightKg(weight),target,weeks:template.weeks.length-(when.firstWeek||1)+1});
      }
      // The first week's sessions, asked for by the screen before the start (?first=1).
      if(!running&&url.searchParams.get('first')==='1'){
        // The usual week as the start saves it: the plan's days, no long day of an earlier ride or run plan.
        const gym=template.sport==='gym',usual=sanitizeWeekPlan({...prefs,days:own?withSportDays(prefs,template.sport,own).days:need.days,...(gym?{}:{longDay:null})});
        const target=Number(url.searchParams.get('targetSeconds'));
        const mine={templateId:template.id,sport:template.sport,startDate:when.startDate,firstDay:when.firstDay||null,left:leftAtStart(when,today),raceDate:when.raceDate||null,raceKm:race?.km??template.race?.km??null,target:target>0?target:null,...(sports?{sports}:{})};
        // Sick, injured or on a break: the plan waits, so there is no first week to show, only why (paused).
        const state=trainingStatus(await getAthleteState(env.DB,{date:when.firstWeek>1?today:when.firstDay||when.startDate}).catch(()=>null));
        if(state.paused)preview.paused=state.status;
        if(gym||!state.paused)try{
          if(gym){
            const [setup,profile,first]=await Promise.all([trainingSetup(env.DB),dashboardProfile(env).catch(()=>null),weekOnceStarted(env,prefs,usual,when.startDate)]);
            // The session lengths the week planner gives that week, as the gym plan of a day takes them.
            const targets=await computeWeekTargets(env,ctx,when.startDate,first,{look:true}).catch(()=>null);
            const sets=gymPlanSets({templateId:template.id,startDate:when.startDate,left:leftAtStart(when,today),perWeek},{usual,first,chipOn:date=>targetFor(targets,date,'gym'),from:[when.firstDay||when.startDate,today].sort().at(-1),setup,profile});
            if(!state.paused)preview.first=sets.first;
            preview.weeks.forEach((w,i)=>{w.sets=sets.weeks[i];});
          }else Object.assign(preview,await planFirstWeek(env,ctx,mine,{usual,prefs,firstWeek:when.firstWeek||1}));
        }catch(error){console.error('Plan first week unavailable',error.message);}
      }
      return Response.json({status:'ok',...preview,firstWeek:when.firstWeek,raceDate:when.raceDate,...(race?{race}:{})},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({status:'error',message:error.message},{status:400})}
  }
  // One week of the active ride or run plan: its sessions with their steps,
  // which are done and which can still be changed (GET ?week=N).
  // Training → plan overview (plan-overview.js): the plan week by week, done
  // and coming, for the overview and phase screens. Lighter than /app/api/plans:
  // the plan, the week plan and one read of the done days per plan.
  if(url.pathname==='/app/api/plans/overview'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    try{
      const today=localToday(),[{active,gym},prefs]=await Promise.all([syncedPlans(env,today),getWeekPlan(env.DB).catch(()=>({}))]);
      const [doneActive,doneGym]=await Promise.all([
        active&&today>=active.startDate?planSportDates(env,active,active.startDate,shiftDate(today,1)).catch(()=>[]):[],
        gym&&today>=gym.startDate?env.DB.prepare("SELECT DISTINCT substr(workout_date,1,10) AS d FROM strength_sets WHERE user_id=? AND completed=1 AND workout_date>=? AND workout_date<?").bind(env.USER_ID,gym.startDate,shiftDate(today,1)).all().then(r=>(r.results||[]).map(x=>x.d)).catch(()=>[]):[]
      ]);
      return Response.json({status:'ok',
        active:active?planOverview(active,{today,doneDates:doneActive,days:sportDays(prefs.days,active)}):null,
        activeGym:gym?planOverview(gym,{today,doneDates:doneGym,days:sportDays(prefs.days,'gym')}):null
      },{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({status:'error',message:error.message},{status:400})}
  }
  if(url.pathname==='/app/api/plans/week'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    try{
      const today=localToday(),plan=(await syncedPlans(env)).active,n=Number(url.searchParams.get('week'));
      if(!plan)throw new Error(L('Nemáš aktivní plán.', 'You have no active plan.'));
      const monday=shiftDate(plan.startDate,(Math.max(1,Math.round(n)||1)-1)*7),pw=planWeek(plan,monday);
      if(!pw)throw new Error(L('Tento týden v plánu není.', 'This week is not in the plan.'));
      const [targets,thresholds,doneDates]=await Promise.all([
        computeWeekTargets(env,ctx,monday,null,{original:true}).catch(()=>({items:[]})),
        cached(env,ctx,'thresholds',()=>athleteThresholds(env)).catch(()=>({})),
        planSportDates(env,plan,monday,shiftDate(monday,7)).catch(()=>[])
      ]);
      const done=new Set(doneDates),sessions=[],sports=planSports(plan);
      // Each session the plan or the athlete changed says why and what it was (planChanges).
      for(const x of planChanges(targets.items||[],targets.original||[],plan,monday).filter(x=>sports.includes(x.sport)&&(plan.sport==='triathlon'||(x.slot||0)===0)&&x.plan?.workoutId)){
        // Shorter for the day's free time: the plan's workout at that length.
        if((x.planMinutes||x.cappedFrom)&&x.plan.family&&x.sport!=='swim')x.plan.workoutId=planWorkoutId(x.sport,x.plan,x.minutes,x.plan.shiftBy||0)||x.plan.workoutId;
        const library=await getWorkout(env.DB,x.plan.workoutId).catch(()=>null);
        let workout=null;
        if(library){
          // As the session is saved: indoors or out as planned (a swim in the pool, fitted to its length).
          const w=renderForEnvironment(library,x.environment==='indoor'||x.environment==='outdoor'?x.environment:x.sport==='swim'?'indoor':'outdoor',{poolLength:thresholds?.poolLength});let structure=[];try{structure=JSON.parse(w.structure_json||'[]')}catch{}
          w.steps=athleteSteps(structure,x.sport,w.environment,thresholds);w.duration_minutes=athleteMinutes(w,structure,x.sport,thresholds);
          workout={id:w.id,name:planName(w.name),sport:w.sport,environment:w.environment,duration_minutes:w.duration_minutes,target_load:w.target_load,intensity_factor:w.intensity_factor,description:w.description,steps:w.steps};
        }
        sessions.push({date:x.date,sport:x.sport,label:planName(x.label),kind:x.plan.kind,minutes:x.minutes,workoutId:x.plan.workoutId,workout,done:done.has(x.date),editable:x.date>=today&&!done.has(x.date),edited:Boolean(plan.edits?.[x.plan.movedFrom||x.date])&&!plan.edits[x.plan.movedFrom||x.date].auto,...(x.plan.change?{change:x.plan.change}:{})});
      }
      // This week's free time by weekday ("Time this week"), and whether it is its own.
      const weekPrefs=await getWeekPlan(env.DB,monday,{calendar:false}).catch(()=>null);
      const time=weekPrefs?{days:freeMinutes(weekPrefs),own:weekPrefs.source==='week',weekB:Boolean(weekPrefs.weekB)}:null;
      return Response.json({status:'ok',week:pw.week,weeksCount:pw.weeks,monday,phaseLabel:pw.spec.gym?.name??phaseLabel(pw.spec.phase,plan.sport),sessions,weekDays:plan.weekDays?.[monday]??null,...(time?{time}:{})},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({status:'error',message:error.message},{status:400})}
  }
  {const r=await handleThresholdApi(request,env,ctx,url,session,internalAuth);if(r!==undefined)return r;}
  if(url.pathname.startsWith('/app/api/workouts/')){
    const r=await handleWorkoutsApi(request,env,ctx,url,session,internalAuth);
    if(r)return r;
  }

  if(url.pathname==='/app/api/assistant'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    // What the request carries reaches the coach's prompt, so its size is capped
    // (a message of 4000 characters, the app's context and a chat id fit many times).
    const raw=await request.text().catch(()=>'');
    if(raw.length>ASSISTANT_REQUEST_CHARS+ASSISTANT_IMAGE_CHARS)return Response.json({message:L('Požadavek je moc velký.', 'The request is too large.')},{status:413});
    let body;try{body=JSON.parse(raw)||{};}catch{body={};}
    // At most one photo, sent to the AI with this message only and never stored.
    const image=body.image==null?null:String(body.image);
    if(image!=null&&!validCoachImage(image))return Response.json({message:L('Fotku se nepodařilo poslat. Zkus jinou.', 'The photo couldn\'t be sent. Try another one.')},{status:400});
    if(raw.length-(image?.length||0)>ASSISTANT_REQUEST_CHARS)return Response.json({message:L('Požadavek je moc velký.', 'The request is too large.')},{status:413});
    const message=String(body.message||'').trim()||(image?L('Podívej se na fotku.', 'Have a look at the photo.'):'');
    if(!message||message.length>4000)return Response.json({message:L('Zadej požadavek do 4000 znaků.', 'Enter a request of up to 4,000 characters.')},{status:400});
    // The chat keeps only a mark where the photo was.
    const saved=image?L('[Fotka] ', '[Photo] ')+message:message;
    // A lasting preference is saved only once the request has been answered.
    // "Nenavrhuj mi kolo" turns the sport off (sport-choice.js) before the answer,
    // so the answer keeps to it; it is a setting with Undo, not a memory.
    // With AI the coach itself saves what to remember (memory.save); the
    // sentence rule is left for the answer without AI.
    // A ghost chat (Dočasný chat, assistant-chats.js): the coach reads what he
    // knows, but nothing of the chat is kept: no memory, note, summary or sport
    // setting. The chat decides, so a ghost chat stays one whatever the request says.
    const ghost=body.ghost===true||Boolean(body.chatId&&(await ensureAssistantChats(env.DB).then(()=>ownedChat(env.DB,body.chatId)).catch(()=>null))?.ghost);
    const noSport=ghost?null:sportExclusion(message),athleteState=await getAthleteState(env.DB);
    const memory=noSport||ghost||env.OPENAI_API_KEY||athleteState.memoryOff?null:explicitPreference(message);
    const saveMemory=()=>memory?updateAthleteState(env.DB,{memory}).catch(error=>{console.error('Preference save failed',error.message);}):null;
    // Each answer belongs to a chat; without a known chat id a new chat starts.
    // The answer's id comes back as messageId: copy and the thumbs under it point to it.
    // A streamed answer knows its chat before the model runs (reply below).
    let answerChat=body.chatId;
    const remember=async (answer,model=null)=>appendChatTurnIds(env.DB,answerChat,saved,answer,{ghost,model}).catch(error=>{console.error('Chat save failed',error.message);return {chatId:null,messageId:null};});
    if(!env.OPENAI_API_KEY){if(!memory)return Response.json({status:'unavailable',message:L('AI teď není dostupná. Zkus to později.', 'AI isn\'t available right now. Try again later.')},{status:503});await saveMemory();return Response.json({status:'ok',answer:L('Zapamatoval jsem si: ','I\'ll remember: ')+memory,memorySaved:memory,...await remember('Zapamatoval jsem si: '+memory)});}
    // Food and drink cards (coach-food-cards.js): Chat v1 and app API 5; elsewhere water and corrections log as before.
    const foodCards=chatV1On(env)&&(level=>level===null||level===undefined||Number(level)>=5)(appApiLevel(request)??body.appApi);
    // The Zapsat trénink card from API 6: the app writes it to Apple Health and takes it back on Vrátit.
    const activityLog=chatV1On(env)&&(level=>level===null||level===undefined||Number(level)>=6)(appApiLevel(request)??body.appApi);
    const dayCards=chatV1On(env)&&(level=>level===null||level===undefined||Number(level)>=7)(appApiLevel(request)??body.appApi);
    const weekSports=chatV1On(env)&&(level=>level===null||level===undefined||Number(level)>=8)(appApiLevel(request)??body.appApi);
    const bodyCards=chatV1On(env)&&(level=>level===null||level===undefined||Number(level)>=9)(appApiLevel(request)??body.appApi);
    const sleepCards=chatV1On(env)&&(level=>level===null||level===undefined||Number(level)>=10)(appApiLevel(request)??body.appApi);
    const setupCards=chatV1On(env)&&(level=>level===null||level===undefined||Number(level)>=11)(appApiLevel(request)??body.appApi);
    const settingsCards=chatV1On(env)&&(level=>level===null||level===undefined||Number(level)>=12)(appApiLevel(request)??body.appApi);
    // "Měl jsem snickers": a draft of food entries to confirm, not a coach answer.
    if(body.mode!=='coach'&&!image&&isFoodLogMessage(message,{cards:foodCards})){
      try{const draft=await buildFoodDraft(env,message,localToday());if(draft.items.length){const answer=foodDraftSummary(draft);return Response.json({status:'ok',kind:'food_draft',draft,answer,...await remember(answer)},{headers:{'Cache-Control':'no-store'}});}}
      catch(error){console.error('Food sentence failed',error.message);}
    }
    // The chat so far decides the depth too: a follow-up keeps the topic's context.
    const date=localToday(),appContext=assistantAppContext(body.appContext,date),chat=await chatContext(env.DB,body.chatId,{withIds:true}).catch(()=>({turns:[],firstId:null,more:false})),conversation=chat.turns;
    // "Potvrzuju": the open cards under the last answer go through as if
    // tapped (in answerMessage), before the data is read, so the answer sees
    // the changed plan. Only today's changes (confirmableToday): a card for
    // another day, a move across days or the week plan needs the tap. Not
    // from a push reply (the cards are not on the lock screen), and a bare
    // "Jo" after a question in the answer answers the question, not the cards.
    const yes=ghost||body.pushReply?false:chatConfirmation(message);
    const drafts=yes&&!(yes==='weak'&&answerAsks(conversation))?await openDraftsOfLastAnswer(env.DB,body.chatId,dayStartSql(date),date).catch(()=>[]):[];
    // A message to the coach counts against the week's allowance (coach-allowance.js);
    // a tap on the coach's chip or a bare confirmation of today's cards is a free reply.
    const chip=!ghost&&body.reply?await takeChipAnswer(env.DB,body.chatId,body.reply,message).catch(()=>false):false;
    const freeKind=chip?'chip':drafts.length&&confirmationOnly(message)?'confirm':null;
    let claim;
    try{claim=freeKind?await claimFreeReply(env,body.chatId,freeKind):await claimCoachMessage(env,body.chatId);}
    catch(error){if(chip&&error.coachAllowance)await giveChipBack(env.DB,body.chatId,body.reply).catch(()=>null);if(error.coachAllowance)return Response.json({status:'coach_allowance_used',message:error.message,coachAllowance:error.coachAllowance},{status:429,headers:{'Cache-Control':'no-store'}});console.error('Coach allowance read failed',error.message);claim={kind:'message'};}
    // A message paid with a bought pack: its AI counts in the group "packs" (ai-limit-share.js aiGroup).
    if(claim?.kind==='pack')env.AI_PACK_MESSAGE=true;
    // What the coach knows beyond this chat's last 60 messages (coach-notes.js):
    // the older part of a long chat, the notes of the last days, the end of
    // another chat today and what no longer holds. Nothing of it with memory off.
    const remembers=!athleteState.memoryOff,keeps=remembers&&!ghost;
    const [olderPart,recentChats,otherToday]=await Promise.all([
      chat.more?chatSummary(env.DB,body.chatId).catch(()=>null):null,
      remembers?recentNotes(env.DB,{today:date,days:coachNoteDays(env)}).catch(()=>[]):[],
      remembers?earlierToday(env.DB,body.chatId,{today:date}).catch(()=>[]):[]
    ]);
    const healthSince=healthMemorySince(athleteState);
    // Nemoc or Zranění for days without an end: the coach asks once a day, in the day's first chat (point 3).
    // Not in a ghost chat: the answer there would not be kept, so the next chat would ask again.
    const askIfBetter=!ghost&&!!statusCheck(athleteState,date)&&!conversation.length&&!otherToday.length;
    const memoryCtx={...(olderPart?{chatSoFar:olderPart.text}:{}),...(recentChats.length?{recentChats}:{}),...(otherToday.length?{earlierToday:otherToday}:{}),...(remembers&&athleteState.pastMemories?.length?{pastMemory:athleteState.pastMemories.map(p=>p.text)}:{}),...(healthSince.length?{healthMemorySince:healthSince}:{})};
    // A photo needs the full context: a plan on it becomes workout cards.
    const asked=assistantTask(message,body.appContext?appContext:null,conversation),task=image&&['simple','quick','adjustment'].includes(asked)?'planning':asked,started=Date.now();
    const availabilityMinutes=Number.isFinite(Number(body.availabilityMinutes))?Number(body.availabilityMinutes):null;
    const manualReadiness=Number.isFinite(Number(body.manualReadiness))?Number(body.manualReadiness):null;
    // The goal and the preferences are the athlete's saved ones: the request
    // cannot replace them (they would reach the prompt word for word).
    const goal=null,preferences={};
    // A push reply carries the app's API level it was sent from (coach-push-reply.js).
    const oldAppCards=(level=>level!==null&&level!==undefined&&!(Number(level)>=2))(appApiLevel(request)??body.appApi);
    // The redesign's cards ("Plan around your knee?") only for an app that draws them (API level 3).
    const redesignCards=Number(appApiLevel(request)??body.appApi)>=3;
    let madeInChat=[];
    const madeInChatText=()=>L('Hotovo: ','Done: ')+madeInChat.filter(c=>c.done).map(c=>c.proposal).join('; ')+L('. Na zbytek zprávy teď neumím odpovědět, zkus to prosím znovu.','. I couldn\'t answer the rest of your message now, please try again.');
    const answerMessage=async (onAnswer,onProgress=()=>{},onStep=()=>{})=>{
      let inputs={},coachCtx={date,now:localNow()},selected=null,focus=null,sleepYear=null;
      // The thinking steps with the athlete's numbers (coach-steps.js); the app shows them as they come.
      // A follow-up shows only what this answer adds; the same inputs stay out of the list (REPEATED_STEPS).
      const followUp=conversation.some(t=>t.role==='assistant');
      const steps=stepList(),step=s=>{if(steps.add(s)&&!(followUp&&REPEATED_STEPS.has(s.id)))onStep(s);};
      // The confirmed cards (yes and drafts above).
      if(drafts.length)onProgress(L('Provádím potvrzené změny…', 'Making the confirmed changes…'));
      const confirmedInChat=await confirmInChat(drafts,async draftId=>{
        const actionUrl=new URL('https://internal/app/api/assistant/action');
        const r=await handleDashboardApi(new Request(actionUrl,{method:'POST',headers:{Origin:actionUrl.origin,'Content-Type':'application/json'},body:JSON.stringify({draftId,decision:'confirm'})}),env,ctx,actionUrl,{signedIn:true});
        const out=await r.json().catch(()=>({}));
        return {ok:r.ok&&out.status==='ok'&&out.action!=null,message:out.message};
      });
      madeInChat=confirmedInChat;
      // "Vrať to zpátky" (Chat v1): the last change of the plan from this chat today goes back first.
      const undoAsked=!ghost&&!body.pushReply&&chatV1On(env)&&chatUndo(message);
      const last=undoAsked?await lastUndoInChat(env.DB,body.chatId,dayStartSql(date)).catch(()=>null):null;
      const undoneInChat=!undoAsked?null:!last?{done:false,reason:L('V tomhle chatu dnes není žádná změna, kterou by šlo vrátit.','There is no change in this chat today that could be undone.')}:last.stale?{proposal:last.proposal,done:false,reason:L('Poslední změna z tohohle chatu už je vrácená; starší změnu vrátí tlačítko Vrátit u její karty.','The last change from this chat is already undone; an older one goes back with the Undo button on its card.')}:await undoTokens(env,last,ctx);
      if(undoneInChat?.done)madeInChat=[...madeInChat,{proposal:L('vráceno: ','undone: ')+undoneInChat.proposal,done:true}];
      // The steps the app shows under the question (CoachThinking), each one
      // what the server really does: the data, the day's ride or run review when
      // there is one, then the model writing. Never a step the model writes.
      onProgress(L('Kouč čte tvoje data…', 'The coach is reading your data…'));
      if(task!=='simple'){
        ctx.waitUntil(reconcileWorkoutLibraryCompletions(env,ctx,internalAuth).catch(error=>console.error('Assistant reconciliation failed',error.message)));
        // Started alongside the other reads, awaited where its step shows.
        const sleepYearAsked=asksSleepYearAgo(message),historyLoading=sleepYearAsked||historyWanted(message,conversation)?coachHistory(env,ctx,internalAuth,date).catch(error=>{console.error('Coach history failed',error.message);return null;}):null;
        const [loaded,athleteFeedback,notes,prefs,blockHistory,thresholds,earlierProposals]=await Promise.all([
          loadCoachInputs(env,ctx,internalAuth,date,{performance:true}),recentWorkoutFeedback(env.DB,shiftDate(date,-28)),listReflections(env.DB,{limit:5}).catch(()=>[]),
          getWeekPlan(env.DB,date).then(async prefs=>({...prefs,weather:task==='adjustment'?null:await weekForecast(env,ctx,prefs.location,mondayOfDate(date))})),
          task==='block'?planningHistory(env,date,84):null,
          cached(env,ctx,'thresholds',()=>athleteThresholds(env)).catch(()=>null),
          recentCoachProposals(env).catch(()=>[])
        ]);
        const internalJson=async path=>{const response=await handleDashboardApi(new Request('https://internal'+path),env,ctx,new URL('https://internal'+path));if(!response.ok)throw new Error(L('Vybraný trénink se nepodařilo načíst.', 'The selected workout couldn\'t be loaded.'));return response.json();};
        selected=await selectedAssistantContext(appContext,loaded,{wanted:requestedMuscles(message),loadGym:date=>internalJson('/app/api/gym?date='+date),loadWeek:start=>internalJson('/app/api/week?start='+start),loadPrefs:start=>getWeekPlan(env.DB,start)});
        loaded.week=selected.week;
        inputs=loaded;focus=loaded.focus;Object.assign(preferences,prefs);
        // Each day's time budget comes from its own week's plan.
        const thisWeek=mondayOfDate(date),mondays=[...new Set(selected.week.days.filter(d=>d.date>=date).map(d=>mondayOfDate(d.date)))];
        // The capabilities of the sport the coach works on (a runner's run rows, not the ride's).
        const chatSport=engineSport(focus,selected.appContext,message);
        const [planList,{capabilities,level:experience,levels:experienceLevels}]=await Promise.all([Promise.all(mondays.map(async w=>[w,w===thisWeek?prefs:await getWeekPlan(env.DB,w).catch(()=>null)])),capabilitiesWithLevel(env.DB,chatSport)]);
        const plans=new Map(planList);
        const safety=actionSafetyContext(selected.week.days,date,day=>plans.get(mondayOfDate(day)));
        // The forecast for the open week too, when it is not this one.
        const openWeekWeather=task!=='adjustment'&&selected.appContext.weekStart!==thisWeek?await weekForecast(env,ctx,prefs.location,selected.appContext.weekStart).catch(()=>({})):{};
        const coachNotes=notes.map(r=>({date:r.date,text:r.text}));
        // "Za poslední rok?": averages over 30 days, 90 days and a year (coach-history.js), read only for such a question.
        const stretch=await historyLoading,history=stretch?.facts;
        // Only for that question; the coach gets the card's own numbers, so the text and the card agree.
        if(sleepYearAsked)sleepYear=stretch?.sleepYear||null;
        step(historyStep(history));
        for(const s of bodySteps({date,inputs}))step(s);
        coachCtx=coachContext({...inputs,availabilityMinutes,manualReadiness,goal,preferences,capabilities,experience,experienceLevels,athleteFeedback,coachNotes,athleteState,workoutRatings:await recentWorkoutRatings(env.DB,{since:shiftDate(date,-28),limit:12}),thresholds,profile:inputs.profile,focus,sport:chatSport,appContext:selected.appContext,message,dayMinutes:availabilityOn(prefs,date).minutes??null,now:localNow(),availabilityByDate:safety.availabilityByDate});
        if(history)coachCtx.history=sleepYear?{...history,sleepCardUnderAnswer:sleepYearFacts(sleepYear)}:history;
        // The athlete's other sports and their practices and matches ahead (Plan settings);
        // only an app that shows the card (API level 4) gets one to add.
        const ownSports=(inputs.profile?.otherSports||[]).filter(isOtherSport);
        if(ownSports.length){
          coachCtx.otherSports={sports:ownSports.map(type=>({type,name:typeName(type)})),planned:selected.week.days.filter(d=>d.date>=date).flatMap(d=>((plans.get(mondayOfDate(d.date))?.events||[])[(new Date(d.date+'T12:00:00Z').getUTCDay()+6)%7]||[]).map(e=>({date:d.date,type:e.type,name:typeName(e.type),kind:e.kind,minutes:e.minutes})))};
          if(Number(appApiLevel(request)??body.appApi)>=4)coachCtx.otherEventCards=true;
        }
        // Log or take back a pill of the last week (the cycle shared): an app that shows the card (API level 13).
        if(coachCtx.cycle&&chatV1On(env)&&Number(appApiLevel(request)??body.appApi)>=13){const pills=pillsForCoach({...inputs.profile?.cycle,date});if(pills){coachCtx.cycle={...coachCtx.cycle,pills};coachCtx.pillCards=true;}}
        Object.assign(coachCtx,{availability:prefs.availability,weeklyActivities:prefs.weeklyActivities,weather:{...(prefs.weather||{}),...openWeekWeather},coachProposals:earlierProposals},safety);
        // A triathlete's week split and why, so the coach can explain it ("why three swims?").
        if(focus?.sport==='triathlon')coachCtx.triathlonSplit=splitFacts(triathlonSplit({...await triathlonHistory(env).catch(()=>({})),sessions:prefs.weeklyActivities??6,minutes:(prefs.availability||[]).reduce((n,d)=>n+(Number(d?.minutes)||0),0)||null,daysToRace:focus.event?.daysLeft??null}));
        // The active plan's sessions this week, the days the generator will follow.
        const targets=await computeWeekTargets(env,ctx,thisWeek,prefs).catch(()=>null);
        // The multi-week plans the coach can start from the chat (type=plan).
        coachCtx.planTemplates=coachPlanTemplates();
        if(targets?.plan)coachCtx.trainingPlan={name:targets.plan.name,week:targets.plan.week,weeks:targets.plan.weeks,phase:targets.plan.phaseLabel||targets.plan.phase,sessions:(targets.items||[]).filter(x=>x.plan).map(x=>({date:x.date,sport:x.sport,kind:x.plan.kind,label:x.label,minutes:x.minutes}))};
        Object.assign(coachCtx,{appContext:selected.appContext,selectedGym:selected.selectedGym,selectedDay:selected.selectedDay,selectedWeek:selected.selectedWeek},selected.selectedActivity?{selectedActivity:selected.selectedActivity}:{},selected.selectedSession?{selectedSession:selected.selectedSession}:{});
        // A detail screen's own numbers (P1): the meal from the food log, Aurin's
        // own VO2max estimate (never the watch's, T-SCI-1) and the load in words only.
        if(selected.selectedMeal)coachCtx.selectedMeal=selected.selectedMeal;
        const subjectMetric=selected.appContext.subject?.kind==='metric'?selected.appContext.subject.metric:null;
        if(subjectMetric==='vo2max'){const v=vo2maxView({rows:await fitnessEstimatesSince(env.DB,env.USER_ID,shiftDate(date,-97)).then(rows=>rows.filter(r=>r.date<=date)).catch(()=>[]),age:profileAge(inputs.profile,date),sex:inputs.profile?.sex});coachCtx.vo2maxEstimate=v?{value:v.value,date:v.date,change3m:v.change3m}:null;}
        if(subjectMetric==='load'){const b=loadBalance(inputs.fitness?.wellness||[],date);coachCtx.loadBalance=b?{state:b.state,level:b.level,text:b.text}:null;}
        const reviewDay=selected.appContext.date<=date&&selected.selectedDay?selected.appContext.date:date;
        const reviewTraining=reviewDay===date?inputs.daily?.training:selected.selectedDay,reviewed=(reviewTraining?.completed||[]).filter(isRideType);
        step(reviewStep(reviewed));
        if(reviewed.length){const runs=reviewed.filter(a=>/run|treadmill/i.test(a.type||'')).length;onProgress(runs===reviewed.length?L('Kouč se dívá na tvůj poslední běh…', 'Looking at your last run…'):runs?L('Kouč se dívá na tvoje poslední aktivity…', 'Looking at your last activities…'):L('Kouč se dívá na tvoji poslední jízdu…', 'Looking at your last ride…'));}
        const reviews=await rideReviewsForCoach(env,ctx,reviewTraining,reviewDay,inputs.fitness?.wellness,thresholds).catch(()=>[]);
        if(reviews.length)coachCtx.completedRideReviews=reviews;
        step(reviewStep(reviewed,'done'));
        step(todayStep(inputs.daily?.training?.planned||[]));
        // Each note with the name of that day's workout, when the week shows it.
        const doneOn=d=>(selected.week?.days||[]).find(x=>x.date===d)?.completed?.find(a=>a?.name)?.name||null;
        step(notesStep(notes.filter(r=>r.notes).map(r=>({text:r.notes,date:r.date,name:doneOn(r.date)})),usedMemories(athleteState)));
        if(blockHistory)Object.assign(coachCtx,{blockHistory,blockFitness:compactWellness(inputs.fitness.wellness,{date,days:90})||[],historyPeriod:{from:shiftDate(date,-84),to:date,source:'cached activities; missing records remain unknown'}});
      }else focus=await dashboardProfile(env).then(profile=>athleteFocus(profile,date)).catch(()=>null);
      Object.assign(coachCtx,{userInitiated:true,...(focus?.cannotSwim100m?{cannotSwim100m:true}:{}),athleteState:athleteState.status,statusNote:athleteState.note,statusUntil:athleteState.statusUntil,...(askIfBetter?{askIfBetter:true}:{}),...(BROKEN_WORDS.test(message)?{gymStations:stationList()}:{}),...(athleteState.cancelled?.length?{cancelledSessions:athleteState.cancelled}:{}),preferenceMemory:memory?[...new Set([...usedMemories(athleteState),memory])]:usedMemories(athleteState),...memoryCtx,...(sportChanges?{sportsToSuggestChange:{turnedOff:noSport}}:{}),...(ghost?{ghostChat:true}:{}),...(coachCtx.focus?{}:{focus}),conversation});
      const sport=engineSport(focus,selected?.appContext||appContext,message);
      // The library offer is for the day, length and kind the message asks
      // for (chat-ask.js; Revize doporučování tréninků 2026-10-16, nález 9).
      // A strength athlete's gym day today takes no ride or run from the library;
      // another day asked about, or a block, still gets them.
      const gymToday=coachCtx.gymDay&&task==='planning'&&(askedSession(message,date).date??date)===date;
      const searched=(task==='planning'||task==='block')&&!gymToday&&athleteState.status==='active';
      const libraryAsk=searched?chatLibraryQuery({message,date,inputs,sport,todayCoach:coachCtx.gymDay?null:coachCtx.cyclingCoachV2,availabilityMinutes}):null;
      const library=searched?await searchWorkoutLibrary(env.DB,libraryAsk.query,libraryAsk.filters):{workouts:[]};
      coachCtx.workoutLibraryRecommendations=(library.workouts||[]).map(w=>({id:w.id,name:w.name,sport:w.sport||sport,source:w.source_name,sourceKind:w.source_kind,system:w.primary_system,durationMinutes:w.duration_minutes,targetLoad:w.target_load,difficulty:w.difficulty,suitability:w.suitability,challengeGap:w.challenge_gap,structure:w.intervals_description,reasons:w.reasons}));
      if(confirmedInChat.length)coachCtx.confirmedInChat=confirmedInChat.map(({proposal,done,reason})=>({proposal,done,...(reason?{reason}:{})}));
      if(undoneInChat){const {activityKeys,settings,...told}=undoneInChat;coachCtx.undoneInChat=told;}
      // An iPhone app before API 2 cannot show the add and remove cards (app-version.js).
      if(oldAppCards)coachCtx.oldAppCards=true;
      coachCtx.foodCards=foodCards;coachCtx.activityLog=activityLog;coachCtx.dayCards=dayCards;coachCtx.weekSports=weekSports;if(weekSports)coachCtx.offSports=offSports(focus);
      // The last weight and the athlete's Deník items for the weight and journal cards (coach-body-cards.js).
      coachCtx.bodyCards=bodyCards;if(bodyCards){const [w,items]=await Promise.all([latestStoredWeight(env.DB,env.USER_ID).catch(()=>null),journalItemsForCoach(env.DB).catch(()=>[])]);coachCtx.lastWeight=w?{kg:Math.round(Number(w.value_numeric)*10)/10,date:String(w.sample_time||'').slice(0,10)||null}:null;coachCtx.journalItems=items;}
      // Tonight as Today plans it (the evening, bedtime, wake time) for the wake-time card (coach-sleep-type-cards.js).
      coachCtx.sleepCards=sleepCards;if(sleepCards){const [profile,signs]=await Promise.all([dashboardProfile(env).catch(()=>null),bedtimeSigns(env.DB,date).catch(()=>null)]);const t=profile?(()=>{try{return buildToday({date,hour:localHour(),nightSigns:signs,daily:inputs.daily,health:inputs.health,fitness:inputs.fitness,sleep:{sessions:inputs.health?.sleep||[]},profile,checkin:inputs.checkin}).tonight;}catch{return null;}})():null;if(t)coachCtx.tonight={date:t.date,bedtime:t.bedtime,wake:t.wake,wakeSet:t.wakeSet};}
      // The plans, the race, the active place's equipment for the setup cards (coach-setup-cards.js).
      coachCtx.setupCards=setupCards;if(setupCards)Object.assign(coachCtx,await setupContext(env,date,message).catch(()=>({})));
      coachCtx.settingsCards=settingsCards;if(settingsCards)withSettings(coachCtx,await settingsContext(env,()=>cached(env,ctx,'thresholds',()=>athleteThresholds(env))).catch(()=>({})));
      // Chat v1 (coach vision 2026-11-14): its new changes only where the server has it on (staging until it ships).
      if(chatV1On(env))coachCtx.chatV1=true;
      onProgress(L('Kouč píše…', 'The coach is writing…'));
      // With the live check on, the athlete sees the answer only after the
      // checker read it (coach-checker.js), so nothing streams. A photo message
      // is not checked: the checker does not see the photo the coach read.
      // A quick question reads no data: no steps, the one waiting row as before.
      const shows=steps.list.length>0;
      if(shows)step(writingStep());
      // How many chats start, by sport and language: decides whose instructions stay in OpenAI's cache.
      if(task!=='simple'&&task!=='quick'&&!conversation.length)ctx.waitUntil(countCoachStart(env,focus));
      const contextMs=Date.now()-started,checking=coachCheckOn(env)&&!image;
      // Changes confirmed in the text stay made when the answer fails: the chat says so.
      const madeOnly=()=>({status:'ok',answer:madeInChatText(),actions:[],visuals:[],fallback:true});
      let answer=await askCoach(env,message,coachCtx,{focus,actions:true,task,onAnswer:checking?null:onAnswer,image}).catch(error=>{if(!madeInChat.some(c=>c.done))throw error;return madeOnly();}),check=null;
      if(answer.status!=='ok'&&madeInChat.some(c=>c.done))answer=madeOnly();
      if(shows)step(writingStep('done'));
      if(checking&&answer.status==='ok'&&!answer.fallback){
        const rewrite=note=>askCoach(env,message,{...coachCtx,conversation:[...(coachCtx.conversation||[]),{role:'assistant',content:String(answer.answer||'')},{role:'user',content:note}]},{focus,actions:true,task,image});
        // The app keeps the check step only when the check passed or rewrote the answer (check.status).
        const onPhase=phase=>{if(!shows)return;if(phase==='check')step(checkStep());else if(phase==='rewrite'){step(checkStep('done'));step(refineStep());}else if(phase==='done'){step(checkStep('done'));if(steps.list.some(s=>s.id==='refine'))step(refineStep('done'));}};
        ({answer,check}=await checkedCoachAnswer(env,answer,{context:coachCtx,message,rewrite,onPhase}));
      }
      // "I don't eat" checked in the answer's words (food audit J1): a named avoided food gets a note under it.
      const avoided=answer.status==='ok'?avoidedIn(answer.answer,coachCtx.today?.nutrition?.diet?.avoid):null;
      if(avoided)answer={...answer,answer:String(answer.answer||'')+'\n\n'+L('V odpovědi je něco, co máš v seznamu Nejím. Složení si vždy ověř.',"This answer mentions something on your I don't eat list. Always check the ingredients.")};
      // The answer is written; the app keeps the line under it while the proposals are checked.
      if(Array.isArray(answer.actions)&&answer.actions.length)onProgress(L('Kontroluji návrhy…', 'Checking the proposals…'));
      coachCtx.userMessage=message;coachCtx.appContext=coachCtx.appContext||appContext;
      coachCtx.oldAppCards=oldAppCards;coachCtx.gymPlan=appContext.sport==='gym'?selected?.gymPlan:inputs.gym;
      const checked=validateCoachActions(answer.actions,coachCtx,date,{userInitiated:true}),actions=notConfirmedAgain(checked,confirmedInChat),proposals=[];await ensureCoachInboxTable(env.DB);
      // What the coach saved from the athlete's words is kept at once and shown
      // under the answer with Undo. What the answer says no longer holds is only
      // proposed: the athlete confirms it under the answer (Forget / Update), so
      // text from the data the coach reads cannot quietly change the memory.
      // Saved before the previews, so a pain or a broken machine told now shapes them.
      const saves=keeps&&!noSport?memorySaves(answer.memory,athleteState.memories):[];
      if(saves.length)await updateAthleteState(env.DB,{saves}).catch(error=>{console.error('Coach memory save failed',error.message);saves.length=0;});
      // One pain told now: the card "Plan around your knee?" with the sports to rest (coach-actions.js planAroundCard).
      const around=saves.length&&!ghost&&redesignCards?planAroundCard(saves,{paused:pausedSports(athleteState),date}):null;
      if(around)actions.push(around);
      // A proposed workout is prepared right away, so the chat shows it (profile,
      // exercises) and confirming plans exactly this one.
      // Several gym days in one answer are built as a block: each sees the others.
      const gymCards=actions.filter(a=>a.type==='workout'&&a.sport==='gym'&&!a.trim);
      for(const a of actions)if(a.type==='workout'){
        onProgress(L('Připravuji náhled tréninku…', 'Preparing the workout preview…'));
        if(gymCards.length>1&&gymCards.includes(a))a.block={gymDays:gymCards.filter(x=>x!==a).map(x=>x.date),weekSessions:gymCards.filter(x=>x!==a&&x.preview?.plan?.rows).map(x=>({date:x.date,rows:x.preview.plan.rows}))};
        a.preview=await workoutPreview(env,ctx,a).catch(error=>{console.error('Workout preview failed',error.message);return null;});
        if(a.preview)a.preview.strain=proposalStrain(a,a.preview.workout);
        delete a.block;
      }
      // A proposed plan carries what its card shows: the weeks with their time,
      // the days it trains on and the running plan it would end.
      for(const a of actions)if(a.type==='plan')a.trainingPlan=await coachPlanPreview(env,ctx,a).catch(error=>{console.error('Plan preview failed',error.message);return null;});
      for(const s of cardSteps(actions,actionSummary))step(s);
      // A proposal the checks dropped leaves no "below is the workout" without a card.
      // The rest of a gym plan that the new session replaces is part of its card, not dropped.
      const inReplace=(Array.isArray(answer.actions)?answer.actions:[]).filter(a=>a?.type==='rest'&&a.sport==='gym'&&checked.some(c=>c.replace&&c.date===a.date)).length;
      const dropped=(Array.isArray(answer.actions)?answer.actions.length:0)-inReplace-checked.length;
      // Said as the coach, without the app's inner checks (TF 667: the old line read as an error log).
      // In the language of the answer, which follows the athlete's message (TF 669: a Czech answer got an English line).
      const czech=lang()==='cs'||/[ěščřžýáíéůúťďň]/i.test(String(message||''));
      if(dropped>0)answer.answer=String(answer.answer||'').trimEnd()+(czech?(a)=>a:(a,b)=>b)('\n\n'+(dropped===1?'Tenhle návrh se mi tu nepodařilo připravit.':'Některé návrhy se mi tu nepodařilo připravit.')+' Napiš, co upravit, a zkusím to znovu.','\n\n'+(dropped===1?'I couldn\'t set that one up here.':'I couldn\'t set some of those up here.')+' Tell me what to change and I\'ll try again.');
      await saveMemory();
      const changes=keeps?memoryChanges(answer.memory,athleteState.memories):{forgotten:[],updated:[]};
      // The chat keeps a one-line summary of the proposals, so later turns can refer to them.
      const note=actionsNote(actions),{chatId,messageId}=await remember(answer.answer+(note?'\n\n'+note:''),answer.model);
      // The day gets its note after midnight; a long chat's older part its summary, after the answer.
      if(remembers||ghost)await queueDayNote(env.DB,date).catch(error=>console.error('Day note not queued',error.message));
      if(chat.more&&chatId&&chat.firstId&&!ghost)ctx.waitUntil(summarizeChatStart(env,chatId,chat.firstId).catch(error=>console.error('Chat summary failed',error.message)));
      const coachAllowance=await recordCoachMessage(env,chatId,claim).catch(error=>{console.error('Coach message not counted',error.message);return null;});
      // Proposals from earlier days no longer show up as open, but one opened again for a coming day (coach-reopen.js).
      await env.DB.prepare("UPDATE coach_inbox SET status='expired' WHERE user_id=? AND status='draft' AND created_at<? AND draft_json LIKE '%\"coach_action\"%' AND NOT (json_extract(draft_json,'$.reopened') IS 1 AND json_extract(draft_json,'$.action.date')>=?)").bind(env.USER_ID,dayStartSql(date),date).run().catch(error=>console.error('Draft expiry failed',error.message));
      // A workout card keeps the context its quick changes check (coach-quick-change.js).
      const quick=actions.some(a=>a.type==='workout')?quickSnapshot(coachCtx,date):null;
      // Each proposal points to the answer it came with (messageId), so a reopened chat shows it there.
      // A ghost chat left while its answer was written keeps no proposal either.
      for(const action of ghost&&!chatId?[]:actions){const own=action.type==='workout'?quick:null,draft={kind:'coach_action',action,chatId,...(messageId?{messageId}:{}),...(own?{quick:own}:{}),...(ghost?{ghost:true}:{})};const ins=await env.DB.prepare('INSERT INTO coach_inbox(user_id,channel,message,draft_json) VALUES(?,?,?,?)').bind(env.USER_ID,'cycling',message,JSON.stringify(draft)).run();const options=own?quickOptions(action,own):null;proposals.push({...action,draftId:ins.meta?.last_row_id,...(options?{quick:options}:{})});}
      // "From …" and "From memory: …" under the answer, from the steps and the memory the server sent (coach-steps.js sourceLines, AI-5).
      const sources=answer.status==='ok'&&!answer.fallback&&check?.status!=='fallback'?sourceLines(steps.list,{used:answer.memory?.used,memories:coachCtx.preferenceMemory||[]}):null;
      delete answer.memory;
      // The done workout the question is about and the nights against a year ago, as cards under the answer
      // (coach-answer-cards.js). Not on the workout's own screen, where it is open already, nor for a push reply, which draws no card.
      const answered=answer.status==='ok'&&!answer.fallback&&check?.status!=='fallback';
      const workoutDone=answered&&selected&&!body.pushReply&&selected.appContext?.subject?.kind!=='activity'?await doneWorkoutCard({message,date,days:selected.week?.days,
        sessionsOf:async(days,sport)=>{
          // The gym plans decide how a gym session went; a run needs none. One read for all the days.
          const plans=!sport||sport==='strength'?await trainingGymPlans(env,days.map(d=>d.date).sort()[0],days.map(d=>d.date).sort().at(-1),{summary:true}):{};
          return days.flatMap(d=>daySessions(d.date,date,withHeartRateLoad(withoutRunningGym(d.daily.training||{},plans[d.date]),inputs.health?.wellness||[],inputs.profile,d.date),plans[d.date]).sessions);
        }
      }).catch(error=>{console.error('Workout card failed',error.message);return null;}):null;
      const cards={...(workoutDone?{workoutDone}:{}),...(answered&&sleepYear?{sleepYear}:{})};
      // AI Act art. 50(2): the answer says it is AI-generated, next to its model.
      return {...answer,aiGenerated:true,...(Object.keys(cards).length?{cards}:{}),chatId,messageId,actions:proposals,...(sources?{sources}:{}),...(undoneInChat?.activityKeys?{removedWorkouts:undoneInChat.activityKeys}:{}),...(undoneInChat?.settings?{undoneSettings:undoneInChat.settings}:{}),...(confirmedInChat.some(c=>c.done)?{confirmedInChat:confirmedInChat.filter(c=>c.done).map(c=>({...c.action,draftId:c.draftId}))}:{}),coachAllowance,memorySaved:memory||saves[0]?.text||null,memoryChanges:{saved:memory||saves[0]?.text||null,saves:memory?[{text:memory,group:null}]:saves,forgotten:[],updated:[]},memoryProposals:changes,...(sportChanges?{sportChanges}:{}),...(check?{check}:{}),...(steps.list.length?{steps:steps.list}:{}),costUsd:usageCost(answer.model,answer.usage),timings:{contextMs,modelMs:answer.ms,totalMs:Date.now()-started}};
    };
    // A message whose answer failed goes back to the allowance, unless part of
    // the answer already reached the chat.
    // The sport turned off by the message goes back on when no answer came.
    let sportChanges=null;
    const reply=async (onAnswer,onProgress,onChat,onStep)=>{
      let shown=false,newChat=null;
      const show=onAnswer&&(text=>{if(text)shown=true;onAnswer(text);});
      if(noSport)sportChanges=await saveSportChoice(env.DB,env.USER_ID,noSport,false).then(async r=>{if(!r.changed)return null;await bumpCacheVersion(env.DB);return {removed:[noSport]};}).catch(error=>{console.error('Sport choice failed',error.message);return null;});
      // The app learns the chat first: when the connection drops, the answer
      // the server finishes is loaded from it instead of asked (and counted) again.
      if(onChat){const opened=await openChatForAnswer(env.DB,body.chatId,saved,{ghost}).catch(error=>{console.error('Chat not opened',error.message);return null;});if(opened){answerChat=opened.id;if(opened.created)newChat=opened.id;onChat(opened.id);}}
      return answerMessage(show,onProgress,onStep).catch(async error=>{if(newChat)await dropEmptyChat(env.DB,newChat).catch(e=>console.error('Empty chat not dropped',e.message));if(!shown)await releaseCoachMessage(env,claim).catch(e=>console.error('Coach message not released',e.message));if(!shown&&chip)await giveChipBack(env.DB,body.chatId,body.reply).catch(()=>null);if(sportChanges&&!shown)await saveSportChoice(env.DB,env.USER_ID,noSport,true).then(()=>bumpCacheVersion(env.DB)).catch(e=>console.error('Sport choice not undone',e.message));
        // Changes a yes in the text already made stay made: the chat says so instead of an error.
        if(madeInChat.some(c=>c.done)){console.error('Coach answer failed after chat confirmation',error.message);const text=madeInChatText();const ids=await remember(text);return {status:'ok',answer:text,...ids,actions:[],confirmedInChat:madeInChat.filter(c=>c.done&&c.action).map(c=>({...c.action,draftId:c.draftId}))};}
        throw error;});
    };
    if(body.stream)return assistantStreamResponse(reply,{waitUntil:promise=>ctx.waitUntil(promise)});
    try{return Response.json(await reply(null),{headers:{'Cache-Control':'no-store'}});}
    catch(error){if(error.limit)return Response.json({message:error.message},{status:error.status||429});console.error('Assistant request failed',error);return Response.json({message:L('AI odpověď se nepodařilo připravit.', 'The AI answer couldn\'t be prepared.')},{status:502});}
  }
  // "Odpovědět" on a coach push (coach-push-reply.js): the answer is asked like
  // any message in the chat that starts with that push, and comes back as a push.
  // The phone waits for this request in the background (URLSession background
  // upload), so the work ends with the response.
  if(url.pathname==='/app/api/assistant/push-reply'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    const raw=await request.text().catch(()=>'');
    if(raw.length>8000)return Response.json({message:L('Požadavek je moc velký.', 'The request is too large.')},{status:413});
    let body;try{body=JSON.parse(raw)||{};}catch{body={};}
    const text=String(body.text||'').trim();
    if(!text||text.length>PUSH_REPLY_CHARS)return Response.json({message:L('Odpověď je prázdná nebo moc dlouhá.', 'The reply is empty or too long.')},{status:400});
    let chatId=body.chatId==null?null:(await ownedChat(env.DB,body.chatId).catch(()=>null))?.id??null;
    if(foreignPushReply(body,env.USER_ID,chatId!=null))return Response.json({message:L('Tahle notifikace patří jinému účtu.', 'This notification belongs to another account.')},{status:409,headers:{'Cache-Control':'no-store'}});
    if(!chatId){
      const opening=pushOpening(body.title,body.body);
      chatId=opening?await startChatWithCoach(env.DB,body.title,opening):null;
    }
    const stateRead=getAthleteState(env.DB).catch(()=>null);
    const askUrl=new URL('/app/api/assistant',url.origin);
    const response=await handleDashboardApi(new Request(askUrl,{method:'POST',headers:{Origin:url.origin,'Content-Type':'application/json'},body:JSON.stringify({message:text,chatId,mode:'coach',appContext:{view:'today',date:localToday()},pushReply:true,appApi:appApiLevel(request)})}),env,ctx,askUrl,session).catch(error=>{console.error('Push reply failed',error.message);return null;});
    const result=response?await response.json().catch(()=>null):null;
    const answered=response?.ok&&result?.answer;
    if(answered&&result.chatId)chatId=result.chatId;
    const push=answered?replyPush(result,chatId,env.USER_ID):failedReplyPush(result?.message,chatId,env.USER_ID);
    // Settings → Oznámení → Skrýt zdravotní údaje (push.js hidesValues), read while the coach answered.
    const hide=answered&&hidesValues(await stateRead)?'reply':null;
    let sent=0;
    for(const device of await listPushTokens(env.DB)){
      const r=await sendPush(env,device,push.alert,{category:push.category,data:push.data,hide,thread:COACH_THREAD}).catch(error=>({ok:false,error:error.message}));
      if(r.ok)sent++;else if(r.gone)await deletePushToken(env.DB,device.token);else console.error('Coach reply push not delivered',r.status||'',r.reason||r.error||'');
    }
    return Response.json({status:answered?'ok':'error',chatId,sent},{headers:{'Cache-Control':'no-store'}});
  }
  // The list of chats, one chat with its messages, and deleting a chat.
  if(url.pathname==='/app/api/assistant/chats'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    return Response.json({status:'ok',chats:await listChats(env.DB)},{headers:{'Cache-Control':'no-store'}});
  }
  // A word in the athlete's own chats, no AI (assistant-chats.js searchChats).
  // POST, so the word stays out of the address the request logs keep.
  if(url.pathname==='/app/api/assistant/chats/search'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    const limited=await limitBody(request,1024);
    if(limited.response)return limited.response;
    let body;try{body=JSON.parse(await limited.request.text())||{};}catch{body={};}
    return Response.json({status:'ok',results:await searchChats(env.DB,body.q)},{headers:{'Cache-Control':'no-store'}});
  }
  // Every chat at once ("Smazat všechny chaty"), so none beyond the loaded list stays behind.
  if(url.pathname==='/app/api/assistant/chats'&&request.method==='DELETE'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    await deleteAllChats(env.DB);return Response.json({status:'ok'},{headers:{'Cache-Control':'no-store'}});
  }
  const chatPath=url.pathname.match(/^\/app\/api\/assistant\/chats\/(\d+)$/);
  if(chatPath){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.method==='DELETE'){
      if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
      await deleteChat(env.DB,chatPath[1]);return Response.json({status:'ok'},{headers:{'Cache-Control':'no-store'}});
    }
    const chat=await readChat(env.DB,chatPath[1]);
    // The proposals made in this chat, with how they were decided: none is older
    // than the chat's first message, so only the rows since then are read.
    if(chat){
      await ensureCoachInboxTable(env.DB);
      const rows=(await env.DB.prepare("SELECT id,status,draft_json FROM coach_inbox WHERE user_id=? AND draft_json LIKE ? AND created_at>=? ORDER BY id").bind(env.USER_ID,'%"chatId":'+chat.id+',"messageId"%',chat.messages[0]?.createdAt||'9999').all().catch(()=>({results:[]}))).results||[];
      // A confirmed card keeps its Vrátit when the chat opens again (audit K11): the
      // change's token while it is still there and not undone (activity-chat-edits.js).
      const undoRows=rows.some(r=>r.status==='confirmed')?((await env.DB.prepare("SELECT token,change_json FROM activity_undo WHERE user_id=? AND change_json LIKE ?").bind(env.USER_ID,'%"chatId":'+chat.id+',%').all().catch(()=>({results:[]}))).results||[]):[];
      const undoOf=new Map(undoRows.map(u=>{try{const c=JSON.parse(u.change_json);return c.chatId===chat.id&&c.draftId&&!c.undone?[c.draftId,u.token]:null;}catch{return null;}}).filter(Boolean));
      chat.actions=rows.map(r=>{try{const d=parseRenamed(r.draft_json);return d.kind==='coach_action'&&d.chatId===chat.id&&d.messageId?{...d.action,draftId:r.id,draftStatus:r.status,messageId:d.messageId,...(r.status==='confirmed'&&undoOf.has(r.id)?{undo:undoOf.get(r.id)}:{})}:null;}catch{return null;}}).filter(Boolean);
      // "Plan around your knee?" is a card of the redesign app (API level 3) only.
      if(!(Number(appApiLevel(request))>=3))chat.actions=chat.actions.filter(a=>a.type!=='plan_around');
      if(!(Number(appApiLevel(request))>=4))chat.actions=chat.actions.filter(a=>a.type!=='other_event');
      if(!(Number(appApiLevel(request))>=13))chat.actions=chat.actions.filter(a=>!['pill_log','pill_clear'].includes(a.type));
      // The chips of a server question under the chat's last coach message, until one is tapped (coach-questions.js).
      const lastCoach=chat.messages.filter(m=>m.role==='assistant').at(-1);
      const chips=lastCoach&&chat.messages.at(-1)===lastCoach?await questionChips(env.DB,chat.id,lastCoach.id).catch(()=>[]):[];
      if(chips.length)chat.question={messageId:lastCoach.id,chips};
      // The coach's own messages from the rules show their card under the text (the week, the race week).
      const posted=Object.entries((await getAthleteState(env.DB).catch(()=>null))?.posted||{}).find(([,p])=>p.chatId===chat.id);
      if(posted)chat.card={kind:posted[0]==='week'?'week_summary':'race_week',messageId:posted[1].messageId,key:posted[1].key};
      const weekDraft=await readLatestWeekDraft(env.DB,chat.id).catch(()=>null);
      if(weekDraft)chat.weekDraft=formatWeekDraftResponse(weekDraft);
    }
    return chat?Response.json({status:'ok',chat},{headers:{'Cache-Control':'no-store'}}):Response.json({message:'Chat neexistuje.'},{status:404});
  }
  // A topic question tapped in the coach's chat (coach-data-answers.js): its
  // intent answered from the athlete's own data, no AI, not counted, kept in
  // the chat as a question and its answer. Chat v1 only (CHAT_V1).
  if(url.pathname==='/app/api/assistant/data-answer'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    if(!chatV1On(env))return Response.json({status:'unavailable'},{status:404});
    const limited=await limitBody(request,1024);
    if(limited.response)return limited.response;
    let body;try{body=JSON.parse(await limited.request.text())||{};}catch{body={};}
    const intent=String(body.intent||'');
    if(!DATA_INTENTS.includes(intent))return Response.json({message:L('Neznámá otázka.', 'Unknown question.')},{status:400});
    try{
      const date=localToday(),range=dataRange(intent,String(body.range||''));
      // A failed read throws: "no workouts" may be said only when the data did load.
      const api=path=>handleDashboardApi(new Request(url.origin+path,{headers:request.headers}),env,ctx,new URL(url.origin+path),session).then(r=>{if(!r.ok)throw new Error(path.split('?')[0]+' '+r.status);return r.json();});
      const card=await dataAnswer({intent,range,date,load:{
        sleep:(start,end)=>api('/app/api/sleep?start='+start+'&end='+end),
        series:(metric,r)=>api('/app/api/health/series?metric='+metric+'&range='+r),
        training:()=>api('/app/api/training'),
        health:()=>api('/app/api/health')
      }});
      const question=dataQuestion(intent,range);
      const ghost=body.ghost===true||Boolean(body.chatId&&(await ensureAssistantChats(env.DB).then(()=>ownedChat(env.DB,body.chatId)).catch(()=>null))?.ghost);
      const saved=await appendChatTurnIds(env.DB,body.chatId,question,dataAnswerText(card),{ghost}).catch(error=>{console.error('Chat save failed',error.message);return {chatId:null,messageId:null};});
      return Response.json({status:'ok',kind:'data',question,card,...saved},{headers:{'Cache-Control':'no-store'}});
    }catch(error){
      // Nothing is kept in the chat; the app shows the sentence with Try again (status "failed"), never a paid AI answer instead.
      console.error('Data answer failed',error.message);
      return Response.json({status:'failed',kind:'data',message:L('Tvoje data se teď nepodařilo načíst. Zkus to znovu.', 'Couldn\'t load your data right now. Try again.')},{headers:{'Cache-Control':'no-store'}});
    }
  }
  // The thumbs under a coach answer: the answer's id, up or down and a reason
  // from a short list; no AI, no message counted (assistant-chats.js).
  if(url.pathname==='/app/api/assistant/feedback'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    // Refused by its declared length before anything is read (body-limit.js).
    const limited=await limitBody(request,1024);
    if(limited.response)return limited.response;
    let body;try{body=JSON.parse(await limited.request.text())||{};}catch{body={};}
    try{return Response.json(await saveAnswerFeedback(env.DB,body),{headers:{'Cache-Control':'no-store'}});}
    catch(error){return Response.json({message:error.message},{status:error.status||400});}
  }
  // "Vrátit" under a confirmed delete, merge or time change of a done activity.
  if(url.pathname==='/app/api/activity/undo'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{const body=await request.json().catch(()=>({}));const r=await undoActivityChange(env,body.token);await foodUndoGoogle(env,ctx,r);
      r.reopened=await reopenUndone(env,r);
      await bumpCacheVersion(env.DB);return Response.json(r,{headers:{'Cache-Control':'no-store'}});}
    catch(error){return Response.json({message:error.message},{status:error.status||400})}
  }
  if(url.pathname==='/app/api/assistant/action'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const body=await request.json();await ensureCoachInboxTable(env.DB);
      const row=await env.DB.prepare('SELECT * FROM coach_inbox WHERE user_id=? AND id=?').bind(env.USER_ID,Number(body.draftId)).first();
      if(!row)throw new Error(L('Návrh neexistuje.', 'The proposal doesn\'t exist.'));
      const draft=parseRenamed(row.draft_json);if(draft.kind!=='coach_action')throw new Error(L('Neplatný návrh.', 'Invalid proposal.'));
      // "Ukázat návrh" after "Teď ne" (coach-reopen.js).
      if(body.decision==='reopen')return Response.json(await showProposal(env.DB,row,draft,localToday()),{headers:{'Cache-Control':'no-store'}});
      // Never "ok" for a confirm that plans nothing: only a confirmed one is already done.
      if(body.decision==='confirm'&&['rejected','expired'].includes(row.status))throw new Error(L('Tenhle návrh už neplatí. Požádej o nový.', 'This proposal is no longer valid. Ask for a new one.'));
      if(row.status!=='draft'&&(row.status!=='applying'||body.decision==='adjust'))return Response.json({status:'ok',message:L('Návrh už byl vyřízen.', 'The proposal has already been handled.')});
      // Kratší, Delší, Lehčí, Těžší, Jiný den and Zpět: the card changes by rules,
      // without the AI and without counting as a message.
      if(body.decision==='adjust')return Response.json(await adjustCoachDraft(env,ctx,row,draft,body),{headers:{'Cache-Control':'no-store'}});
      if(!['confirm','reject'].includes(body.decision))throw new Error(L('Potvrď nebo odmítni návrh.', 'Confirm or reject the proposal.'));
      // Taken before anything is done, so a double tap or a confirm from the push
      // and the app at once acts only once; a claim older than two minutes is a
      // request that died midway. A change that fails puts the proposal back.
      const claimed=await env.DB.prepare("UPDATE coach_inbox SET status='applying',confirmed_at=CURRENT_TIMESTAMP WHERE user_id=? AND id=? AND (status='draft' OR (status='applying' AND confirmed_at<datetime('now','-2 minutes')))").bind(env.USER_ID,row.id).run();
      if(claimed.meta?.changes!==1)return Response.json({status:'ok',message:L('Návrh už byl vyřízen.', 'The proposal has already been handled.')});
      let result=null;
      try{
      if(body.decision==='confirm'){
        const a=draft.action;
        // A proposed end date applies only while it is still in the future.
        if(a.type==='status'){result=await updateAthleteState(env.DB,{status:a.status,note:a.reason,statusUntil:a.statusUntil&&a.statusUntil>localToday()?a.statusUntil:null});await syncedPlans(env).catch(()=>null);}
        // The sports the athlete kept on its chips rest while the pain is remembered.
        else if(a.type==='plan_around'){const chosen=Array.isArray(body.sports)?body.sports.filter(x=>(a.sports||[]).includes(x)):a.sports||[];result=await updateAthleteState(env.DB,{planAround:{memory:a.memory,sports:chosen}});draft.action={...a,sports:chosen};await syncedPlans(env).catch(()=>null);await bumpCacheVersion(env.DB);}
        else if(['gym_swap','gym_add','gym_remove'].includes(a.type)){
          if(!validTrainingDay(a.date)||a.date<localToday())throw new Error(L('Návrh je určený pro minulý den. Požádej o nový návrh.', 'The proposal is for a past day. Ask for a new proposal.'));
          assertTrainingAllowed(await getAthleteState(env.DB));
          const latest=await readGymPlan(env.DB,a.date),values=applyGymChange(latest.values,a);
          // The day's gym event as it was (or none, when it had none), so Vrátit puts it back too; read before the save, and a failed read stops the change.
          const oldEvent=await gymEventOn(env.DB,a.date);
          const saved=await env.DB.prepare('UPDATE gym_plans SET values_json=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND workout_date=? AND values_json=?').bind(JSON.stringify(values),env.USER_ID,a.date,JSON.stringify(latest.values)).run();
          if(saved.meta?.changes!==1)throw new Error(L('Plán se mezitím změnil. Požádej o nový návrh.', 'The plan has changed in the meantime. Ask for a new proposal.'));
          // The calendar, Intervals.icu and the watch get the changed workout too, at its time (prověrka tréninků bod 7).
          const at=await env.DB.prepare("SELECT start_time FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local') AND data_type='planned-workout' AND start_time>=? AND start_time<? AND payload_json LIKE '%WeightTraining%' ORDER BY start_time LIMIT 1").bind(env.USER_ID,a.date,shiftDate(a.date,1)).first().catch(()=>null);
          const startTime=/T(\d{2}:\d{2})/.exec(String(at?.start_time||''))?.[1]||'00:00',gymOf=v=>({date:a.date,rows:v.slice(7),planName:v[2]?.[3]||'Gym',rationale:v[3]?.[1]||''});
          result={status:'ok',date:a.date,values,...await gymUndo(env,draft,latest.values,values,row.id,oldEvent?{event:JSON.parse(oldEvent.event_json)}:{noEvent:true})};
          result.intervals=await writeStrengthPlanToIntervals(env,gymOf(values),{durationMinutes:gymPlanMinutes(values)||60,startTime}).catch(error=>({status:'error',message:error.message}));
        }
        else if(a.type==='other_event'){
          if(!validTrainingDay(a.date)||a.date<localToday())throw new Error(L('Do minulého dne už nelze přidat sport.', 'You can\'t add a sport to a past day.'));
          result={date:a.date,prefs:await addWeekEvent(env.DB,a.date,{type:a.otherType,kind:a.eventKind,minutes:a.minutes})};await bumpCacheVersion(env.DB);
        }
        else if(a.type==='week_sport'){
          assertTrainingAllowed(await getAthleteState(env.DB));
          if(!validTrainingDay(a.date)||a.date<localToday())throw new Error(L('Do minulého dne už nelze přidat sport.', 'You can\'t add a sport to a past day.'));
          result={date:a.date,prefs:await addWeekSport(env.DB,a.date,a.sport)};
        }
        // The plan starts as from Trénink → Plány, with the coach's template, race date and days.
        else if(a.type==='plan'){
          assertTrainingAllowed(await getAthleteState(env.DB));
          const template=getTemplate(a.planId);if(!template)throw new Error(L('Neznámý plán.', 'Unknown plan.'));
          const today=localToday(),startUrl=new URL('https://internal/app/api/plans');
          const start={action:'start',templateId:template.id,...(template.race?{raceDate:a.raceDate,raceKm:a.raceKm}:a.requestedStart&&a.requestedStart>=today?{startDate:a.requestedStart}:{}),...(a.days?{days:a.days}:{})};
          const saved=await handleDashboardApi(new Request(startUrl,{method:'POST',headers:{Origin:startUrl.origin,'Content-Type':'application/json'},body:JSON.stringify(start)}),env,ctx,startUrl,{signedIn:true});
          const savedBody=await saved.json().catch(()=>({}));if(!saved.ok)throw new Error(savedBody.message||L('Plán se nepodařilo založit.', 'The plan couldn\'t be started.'));
          result={status:'ok',sport:template.sport,active:template.sport==='gym'?savedBody.activeGym:savedBody.active};
        }
        // Done activities in Aurin only; the result carries the "Vrátit" token (activity-chat-edits.js),
        // with the card's chat, so the chat's "vrať to" finds it too (coach-chat-confirm.js).
        // Food and drinks (coach-food-cards.js), with Vrátit; a food goes to Google Health as from Jídlo.
        else if(FOOD_CARD_TYPES.includes(a.type)){result=await applyFoodCard(env,a,activityUndoMeta(draft,row.id));if(result.id!=null)result.google=await queueFoodGoogleSafely(env,ctx,result.id,{deleted:Boolean(result.deleted)});await bumpCacheVersion(env.DB);}
        // A done workout as Plus → Log workout; the app writes Apple Health from result.activityKey.
        else if(a.type==='activity_log'){const logUrl=new URL('https://internal/app/api/workouts/manual');result=await applyActivityLog(env,a,activityUndoMeta(draft,row.id),async sent=>{const r=await handleDashboardApi(new Request(logUrl,{method:'POST',headers:{Origin:logUrl.origin,'Content-Type':'application/json'},body:JSON.stringify(sent)}),env,ctx,logUrl,{signedIn:true});const out=await r.json().catch(()=>({}));if(!r.ok)throw new Error(out.message||L('Trénink se nepodařilo zapsat.','The workout couldn\'t be logged.'));return out;});await bumpCacheVersion(env.DB);}
        // Today's morning answer (advice only, never the readiness) and a done activity's effort, with Vrátit (coach-day-cards.js).
        else if(a.type==='feeling'){result=await applyFeeling(env,a,activityUndoMeta(draft,row.id));await bumpCacheVersion(env.DB);}
        else if(a.type==='effort'){const ruleEnv={...env};delete ruleEnv.OPENAI_API_KEY;result=await applyEffort(env,a,activityUndoMeta(draft,row.id),input=>createReflection(ruleEnv,input,day=>reflectionData(env,ctx,internalAuth,day,input.workoutId)));await bumpCacheVersion(env.DB);}
        // A sport off one day of this week (training must be allowed, as adding), or back on in Settings → Sports.
        else if(a.type==='week_sport_remove'){if(!validTrainingDay(a.date)||a.date<localToday())throw new Error(L('Z minulého dne už sport odebrat nejde.','You can\'t remove a sport from a past day.'));result=await applyWeekSportRemove(env,a,activityUndoMeta(draft,row.id));await bumpCacheVersion(env.DB);}
        else if(a.type==='sport_on'){result=await applySportOn(env,a,activityUndoMeta(draft,row.id));await bumpCacheVersion(env.DB);}
        // The day's weight as Tělo → Váha writes it, and a Deník answer, with Vrátit (coach-body-cards.js).
        else if(a.type==='weight'){if(a.date!==localToday())throw new Error(L('Váhu z karty jde zapsat jen v den návrhu.','The card\'s weight can only be logged on the day it was proposed.'));result=await applyWeight(env,a,activityUndoMeta(draft,row.id),async sent=>(await app.fetch(new Request(new URL('/app/api/weight',request.url),{method:'POST',headers:{...internalAuth,'Content-Type':'application/json'},body:JSON.stringify(sent)}),env,ctx)).json());await bumpCacheVersion(env.DB);}
        else if(a.type==='journal'){result=await applyJournal(env,a,activityUndoMeta(draft,row.id));await bumpCacheVersion(env.DB);}
        // Tonight's own wake time as Spánek sets it, and a done activity's type as its detail, with Vrátit (coach-sleep-type-cards.js).
        else if(a.type==='sleep_wake'){const evening=localHour()<6?shiftDate(localToday(),-1):localToday();if(a.date!==evening&&a.date!==localToday())throw new Error(L('Tahle noc už je pryč, nastav vstávání znovu.','That night is over, set the wake time again.'));result=await applySleepWake(env,a,activityUndoMeta(draft,row.id));await bumpCacheVersion(env.DB);}
        else if(a.type==='activity_type'){result=await applyActivityType(env,a,activityUndoMeta(draft,row.id));await bumpCacheVersion(env.DB);}
        // The plan ended, the race date moved, equipment added, a notification off and a workout's place, with Vrátit (coach-setup-cards.js).
        else if(a.type==='plan_stop'){result=await applyPlanStop(env,a,activityUndoMeta(draft,row.id));await bumpCacheVersion(env.DB);}
        else if(a.type==='race_move'){result=await applyRaceMove(env,a,activityUndoMeta(draft,row.id),localToday(),plan=>relaid(env,ctx,plan,localToday()));await bumpCacheVersion(env.DB);}
        else if(a.type==='equipment_add'){result=await applyEquipmentAdd(env,a,activityUndoMeta(draft,row.id));await bumpCacheVersion(env.DB);}
        else if(a.type==='notify_off')result=await applyNotifyOff(env,a,activityUndoMeta(draft,row.id));
        else if(a.type==='cycle_start'){result=await applyCycleStart(env,a,activityUndoMeta(draft,row.id));await bumpCacheVersion(env.DB);}
        else if(a.type==='pill_log'||a.type==='pill_clear'){result=await setPillByCoach(env,a.date,a.type==='pill_log',activityUndoMeta(draft,row.id));await bumpCacheVersion(env.DB);}
        else if(a.type==='threshold'){result=await applyThreshold(env,a,activityUndoMeta(draft,row.id));await bumpCacheVersion(env.DB);}
        else if(a.type==='wahoo_send')result=await applyWahooSend(env,a,activityUndoMeta(draft,row.id));
        else if(a.type==='app_setting')result=await applyAppSetting(env,a,activityUndoMeta(draft,row.id));
        else if(a.type==='environment'){if(a.date<localToday())throw new Error(L('Tenhle trénink už je pryč.','That workout is in the past.'));result=await applyEnvironment(env,a,activityUndoMeta(draft,row.id));await bumpCacheVersion(env.DB);}
        else if(a.type==='activity_kcal'){result=await setActivityKcal(env,{id:a.activityId,kcal:a.kcal},{undo:activityUndoMeta(draft,row.id)});await bumpCacheVersion(env.DB);}
        else if(a.type==='activity_delete'){result=await hideActivity(env,a.activityId,activityUndoMeta(draft,row.id));await bumpCacheVersion(env.DB);}
        else if(a.type==='activity_merge'){result=await mergeActivities(env,[a.activityId,a.otherActivityId],activityUndoMeta(draft,row.id));await bumpCacheVersion(env.DB);}
        else if(a.type==='activity_time'){result=await setActivityTime(env,a.activityId,a.time,activityUndoMeta(draft,row.id));await bumpCacheVersion(env.DB);}
        else if(a.type==='workout'){
          // The workout the chat showed is the one that gets planned: the ride
          // or run goes to the calendar (and Intervals.icu), the gym draft is saved.
          if(!validTrainingDay(a.date)||a.date<localToday())throw new Error(L('Do minulého dne už nelze přidat trénink.', 'You can\'t add a workout to a past day.'));
          let preview=a.preview||await workoutPreview(env,ctx,a);
          // A hard ride or run proposed earlier is checked again for the day as
          // it is now (a red morning, signs of illness, a hard day since): the
          // coach's check gives the same workout, or the proposal is out of date.
          const intense=['vo2max','threshold','tempo','sweet_spot','anaerobic','sprint'];
          if(a.sport!=='gym'&&a.preview&&intense.includes(preview.workout?.primary_system)){
            const fresh=await workoutPreview(env,ctx,a).catch(()=>null),base=id=>String(id||'').replace(/~\d+$/,'');
            if(!fresh?.workout?.id||fresh.replaced||base(fresh.workout.id)!==base(preview.workout.id))throw new Error(L('Od návrhu se změnila tvoje připravenost nebo zátěž a tenhle trénink by dnes kouč nenavrhl. Požádej o nový návrh.', 'Your readiness or load has changed since the proposal and the coach wouldn\'t propose this workout now. Ask for a new proposal.'));
            preview=fresh;
          }
          if(a.sport==='gym'&&a.trim){
            assertTrainingAllowed(await getAthleteState(env.DB));
            // Reading it gives the stored plan today's exercise names, as the proposal has them.
            await readGymPlan(env.DB,a.date);
            const saved=await env.DB.prepare('UPDATE gym_plans SET values_json=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND workout_date=? AND values_json=?').bind(JSON.stringify(a.trim.values),env.USER_ID,a.date,JSON.stringify(a.trim.source)).run();
            if(saved.meta?.changes!==1)throw new Error(L('Plán se mezitím změnil. Požádej o nový návrh.', 'The plan has changed in the meantime. Ask for a new proposal.'));
            result={status:'ok',date:a.date,values:a.trim.values,preview,...await gymUndo(env,draft,a.trim.source,a.trim.values,row.id)};
          }else if(a.sport==='gym'){
            if(!preview.draftId)throw new Error(L('Gym plán se nepodařilo připravit. Požádej o nový návrh.', 'The gym plan couldn\'t be prepared. Ask for a new proposal.'));
            // Another focus (Chat v1): the new plan takes the place of the one the card was made against.
            const oldEvent=a.replace&&chatV1On(env)?await gymEventOn(env.DB,a.date).catch(()=>null):null;
            // A gym on a day without any plan: Vrátit takes it off again. A cancelled plan underneath is not kept, so such a day gets no Vrátit.
            const empty=!a.replace&&chatV1On(env)?await readGymPlan(env.DB,a.date,{includeCancelled:true}).then(async p=>!p.stored&&!p.cancelled?{event:await gymEventOn(env.DB,a.date)}:null).catch(()=>null):null;
            const confirmUrl=new URL('https://internal/app/api/gym/confirm'),saved=await handleDashboardApi(new Request(confirmUrl,{method:'POST',headers:{Origin:confirmUrl.origin,'Content-Type':'application/json'},body:JSON.stringify({draftId:preview.draftId,...(a.replace?{replaceSource:a.replace.source}:{})})}),env,ctx,confirmUrl,{signedIn:true});
            const savedBody=await saved.json().catch(()=>({}));if(!saved.ok)throw new Error(savedBody.message||L('Gym plán se nepodařilo uložit.', 'The gym plan couldn\'t be saved.'));
            result={...savedBody,preview};
            // The plan of the other focus can go back ("Vrátit"), its calendar event too.
            if(a.replace&&oldEvent)Object.assign(result,await gymUndo(env,draft,a.replace.source,(await readGymPlan(env.DB,a.date)).values,row.id,{event:JSON.parse(oldEvent.event_json)}));
            else if(empty)Object.assign(result,await gymUndo(env,draft,null,(await readGymPlan(env.DB,a.date)).values,row.id,{added:true,...(empty.event?{event:JSON.parse(empty.event.event_json)}:{})}));
          }else{
            if(!preview.workout?.id)throw new Error(L('Trénink se nepodařilo připravit. Požádej o nový návrh.', 'The workout couldn\'t be prepared. Ask for a new proposal.'));
            result={...await scheduleWorkoutInIntervals(env,env.DB,{workoutId:preview.workout.id,date:a.date,confirm:true,environment:preview.environment||preview.workout.environment||'outdoor'}),preview};
            // A new one only: a workout already in the plan stays when this is undone.
            if(result.status==='ok'&&result.eventId){const id=String(result.eventId).replace(/^planned:/,''),made=await localWorkout(env.DB,id).catch(()=>null);if(made)Object.assign(result,await plannedUndo(env,draft,{op:'add',id,start:JSON.parse(made.event_json).start_date_local},row.id));}
          }
        }else{
          const id=a.eventId.replace(/^planned:/,''),event=await env.DB.prepare("SELECT start_time,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local') AND data_type='planned-workout' AND external_id=?").bind(env.USER_ID,'planned:'+id).first();
          const payload=event?JSON.parse(event.payload_json||'{}'):null;
          if(!event||String(event.start_time).slice(0,10)!==a.eventSnapshot.date||payload.name!==a.eventSnapshot.name||a.eventSnapshot.date<localToday())throw new Error(L('Plán se mezitím změnil. Požádej o nový návrh.', 'The plan has changed in the meantime. Ask for a new proposal.'));
          if(!id.startsWith('local-')){
            if(!env.INTERVALS_API_KEY)throw new Error(L('Nejprve připoj Intervals.icu.', 'Connect Intervals.icu first.'));
            const latest=await intervalsFetch(env)('https://intervals.icu/api/v1/athlete/0/events/'+encodeURIComponent(id),{headers:{Authorization:intervalsAuthorization(env.INTERVALS_API_KEY),Accept:'application/json'},signal:AbortSignal.timeout(8000)});
            if(!latest.ok)throw new Error(L('Aktuální trénink se nepodařilo ověřit v Intervals.icu.', 'The current workout couldn\'t be verified in Intervals.icu.'));
            const live=await latest.json();if(live.name!==a.eventSnapshot.name||String(live.start_date_local).slice(0,10)!==a.eventSnapshot.date)throw new Error(L('Trénink se v Intervals.icu změnil. Požádej o nový návrh.', 'The workout has changed in Intervals.icu. Ask for a new proposal.'));
          }
          // Chat v1: the app's own ride, run or swim can go back ("Vrátit"); a
          // gym day or a joined pair only by hand.
          const own=id.startsWith('local-')&&!isStrengthEvent(payload)&&!payload.after&&!payload.next;
          if(a.type==='move'){
            result=await movePlannedEvent(env,a);
            const moved=own?await localWorkout(env.DB,id).catch(()=>null):null;
            if(moved)Object.assign(result,await plannedUndo(env,draft,{op:'move',id,from:payload.start_date_local,to:JSON.parse(moved.event_json).start_date_local},row.id));
          }
          else if(a.type==='rest'){
            const link=own?await env.DB.prepare('SELECT sport,workout_id,family,scheduled_date,environment,intervals_external_id FROM workout_schedule_links WHERE user_id=? AND intervals_event_id=?').bind(env.USER_ID,id).first().catch(()=>null):null;
            result=await deletePlannedEvent(env,a);
            if(own)Object.assign(result,await plannedUndo(env,draft,{op:'delete',id,start:payload.start_date_local,link},row.id));
          }
        }
      }
      }catch(error){await env.DB.prepare("UPDATE coach_inbox SET status='draft',confirmed_at=NULL WHERE user_id=? AND id=? AND status='applying'").bind(env.USER_ID,row.id).run().catch(()=>null);throw error;}
      await env.DB.prepare('UPDATE coach_inbox SET status=?,confirmed_at=CURRENT_TIMESTAMP WHERE user_id=? AND id=?').bind(body.decision==='confirm'?'confirmed':'rejected',env.USER_ID,row.id).run();
      const done={plan:L('Plán založen','Plan started'),pill_log:L('Zapsáno','Logged'),pill_clear:L('Záznam zrušen','Undone'),week_sport:L('Přidáno do týdenního plánu','Added to the week plan'),other_event:L('Přidáno do týdenního plánu','Added to the week plan'),gym_add:L('Přidáno do plánu','Added to the plan'),gym_remove:L('Odebráno z plánu','Removed from the plan'),activity_delete:L('Smazáno','Deleted'),activity_log:L('Zapsáno','Logged'),feeling:L('Změněno','Changed'),week_sport_remove:L('Odebráno z týdenního plánu','Removed from the week plan'),sport_on:L('Zapnuto','Turned on'),weight:L('Zapsáno','Logged'),journal:L('Zapsáno','Logged'),sleep_wake:L('Nastaveno','Set'),activity_type:L('Změněno','Changed'),plan_stop:L('Plán ukončen','Plan ended'),race_move:L('Posunuto','Moved'),equipment_add:L('Přidáno','Added'),notify_off:L('Vypnuto','Turned off'),environment:L('Změněno','Changed'),cycle_start:L('Zapsáno','Logged'),threshold:L('Změněno','Changed'),wahoo_send:L('Odesláno','Sent'),app_setting:L('Změněno','Changed'),effort:L('Zapsáno','Logged'),food_delete:L('Smazáno','Deleted'),food_move:L('Přesunuto','Moved'),food_portion:L('Upraveno','Changed'),fluid_add:L('Zapsáno','Logged'),fluid_delete:L('Smazáno','Deleted'),activity_merge:L('Sloučeno','Merged'),activity_time:L('Upraveno','Changed')}[draft.action?.type];
      return Response.json({status:'ok',message:body.decision==='reject'?L('Návrh odmítnut.', 'Proposal rejected.'):done||L('Návrh potvrzen.', 'Proposal confirmed.'),action:draft.action,result,undo:result?.undo||null},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:409})}
  }
  {const r=await handleRecipesApi(request,env,url,session);if(r!==undefined)return r;}
  {const r=await handleHouseholdApi(request,env,url,session,env.USER_DATA_ROUTING==='true'||env.FOOD_CATALOG_ROUTING==='true'?{databaseForUser:id=>deletionDatabase({...env,DB:env.RAW_DB||env.DB},id)}:{});if(r!==undefined)return r;}
  {const r=await handleFoodApi(request,env,ctx,url,session,internalAuth);if(r!==undefined)return r;}
  {const r=await handleCycleApi(request,env,ctx,url,session);if(r!==undefined)return r;}
  {const r=await handleJournalApi(request,env,ctx,url,session,{mornings:(from,to)=>journalMornings(env,ctx,from,to)});if(r!==undefined)return r;}

  // "Nahlásit problém": the user's report with a screenshot and diagnostics (support-report.js).
  if (url.pathname === "/app/api/support/report") return handleSupportReport(request, env, { signedIn: session.signedIn, origin: url.origin });
  // The phone's push token for the morning readiness (push.js): POST saves, DELETE removes.
  if (url.pathname === "/app/api/push/token") return handlePushToken(request, env, { signedIn: session.signedIn, origin: url.origin });
  if (url.pathname === "/app/api/connections" && request.method === "GET") {
    return Response.json(await connectionStatus(env), {headers:{"Cache-Control":"no-store"}});
  }
  // Which device the night and the day come from (source-priority.js); GET is connections' priority.
  if (url.pathname === '/app/api/sources/priority' && request.method === 'POST') {
    if (!session.signedIn) return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if (request.headers.get('Origin') !== url.origin) return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    const body=await request.json().catch(()=>({}));
    const result=await saveSourcePriority(env.DB,env.USER_ID,{night:body.night,day:body.day});
    return Response.json(result,{status:result.code||200,headers:{'Cache-Control':'no-store'}});
  }
  // One Reads from switch under Zdroje dat → Health data (source-reading.js); GET is connections' readOff.
  // Which services sent each type in the last week: the counts under Zdroje dat → Health data (source-sending.js).
  if (url.pathname === '/app/api/sources/sending' && request.method === 'GET') {
    if (!session.signedIn) return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    return Response.json(await readSending(env.DB,env.USER_ID),{headers:{'Cache-Control':'no-store'}});
  }
  if (url.pathname === '/app/api/sources/reading' && request.method === 'POST') {
    if (!session.signedIn) return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if (request.headers.get('Origin') !== url.origin) return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    const body=await request.json().catch(()=>({}));
    const result=await saveReadOff(env.DB,env.USER_ID,{provider:body.provider,type:body.type,on:body.on});
    return Response.json(result,{status:result.code||200,headers:{'Cache-Control':'no-store'}});
  }
  if (url.pathname === '/app/api/connections' && (request.method === 'POST' || request.method === 'DELETE')) {
    if (!session.signedIn) return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if (request.headers.get('Origin') !== url.origin) return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    const body=await request.json().catch(()=>({}));
    if (request.method === 'DELETE') {
      if(body.provider==='apple'){await disconnectAppleHealth(env.DB,env.USER_ID);await bumpCacheVersion(env.DB);return Response.json({status:'ok',message:L('Připojení je odebrané.', 'The connection has been removed.')},{headers:{'Cache-Control':'no-store'}});}
      if(body.provider==='wahoo'){await disconnectWahoo(env);await bumpCacheVersion(env.DB);return Response.json({status:'ok',message:L('Připojení je odebrané a aktivity z Wahoo smazané.', 'The connection has been removed and the Wahoo activities deleted.')},{headers:{'Cache-Control':'no-store'}});}
      if(body.provider==='whoop'){await disconnectWhoop(env);await bumpCacheVersion(env.DB);return Response.json({status:'ok',message:L('Připojení je odebrané a data z WHOOPu smazaná.', 'The connection has been removed and the WHOOP data deleted.')},{headers:{'Cache-Control':'no-store'}});}
      if(body.provider==='ultrahuman'){await disconnectUltrahuman(env);await bumpCacheVersion(env.DB);return Response.json({status:'ok',message:L('Připojení je odebrané a data z prstenu smazaná.', 'The connection has been removed and the ring\'s data deleted.')},{headers:{'Cache-Control':'no-store'}});}
      if(!['google','intervals'].includes(body.provider)) return Response.json({message:L('Neznámé připojení.', 'Unknown connection.')},{status:400});
      // Aurin also gives up its access at Google. The owner's token can be the shared Worker secret, which stays.
      if(body.provider==='google'&&!env.USER_IS_OWNER) await revokeGoogle(env);
      if(body.provider==='intervals'){await disconnectIntervalsApp(env);await deleteConnectionSecret(env,'intervals_athlete');await stopForwardingTo(env.DB,env.USER_ID,'intervals').catch(()=>null);}
      await deleteConnectionSecret(env,body.provider);
      if(body.provider==='google'){await deleteConnectionSecret(env,'google_scopes');await stopForwarding(env.DB,env.USER_ID,'google').catch(()=>null);await stopForwardingTo(env.DB,env.USER_ID,'google').catch(()=>null);}
      await clearConnectionHealth(env,body.provider);
      return Response.json({status:'ok',message:L('Připojení je odebrané.', 'The connection has been removed.')},{headers:{'Cache-Control':'no-store'}});
    }
    // Only OAuth for everyone but the owner (Intervals.icu API terms 3.1; connection-secrets.js intervalsKeyAllowed).
    if(body.provider==='intervals'&&!env.USER_IS_OWNER) return Response.json({message:L('Intervals.icu připoj tlačítkem Připojit.', 'Connect Intervals.icu with the Connect button.')},{status:403});
    if(body.provider!=='intervals'||typeof body.key!=='string'||body.key.trim().length<8||body.key.length>512) return Response.json({message:L('Zadej platný API klíč Intervals.icu.', 'Enter a valid Intervals.icu API key.')},{status:400});
    const apiKey=body.key.trim();
    const check=await fetch('https://intervals.icu/api/v1/athlete/0',{headers:{Authorization:intervalsAuthorization(apiKey),Accept:'application/json'},signal:AbortSignal.timeout(8000)});
    if(!check.ok) return Response.json({message:L('Intervals klíč nepřijal. Zkontroluj klíč v nastavení Intervals.', 'Intervals didn\'t accept the key. Check the key in your Intervals settings.')},{status:400});
    const athlete=await check.json().catch(()=>({}));
    await saveConnectionSecret(env,'intervals',apiKey);
    await deleteConnectionSecret(env,'intervals_athlete');
    await clearConnectionHealth(env,'intervals');
    await env.DB.prepare("DELETE FROM sync_status WHERE user_id=? AND sync_name IN ('initial_intervals','intervals_history')").bind(env.USER_ID).run();
    // What was done while it was not connected goes there too (intervals-catchup.js).
    await scheduleIntervalsCatchUp(env).catch(error=>console.error('Intervals.icu catch-up schedule failed',error.message));
    await initialImport(await connectionEnvironment(env),ctx);
    return Response.json({status:'ok',athleteId:athlete.id||null,message:L('Intervals.icu je připojené', 'Intervals.icu is connected')+(athlete.name?' ('+athlete.name+')':'')+'.'},{headers:{'Cache-Control':'no-store'}});
  }
  if(url.pathname==='/app/api/activity-detail'&&request.method==='GET'){
    const id=url.searchParams.get('id');
    if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id||''))return Response.json({message:L('Neplatná aktivita.', 'Invalid activity.')},{status:400});
    const known=await env.DB.prepare("SELECT external_id FROM health_datapoints WHERE user_id=? AND source_family='intervals' AND data_type='activity' AND external_id=? LIMIT 1").bind(env.USER_ID,'activity:'+id).first();
    if(!known)return Response.json({message:L('Aktivita není v tvé synchronizované historii.', 'The activity isn\'t in your synced history.')},{status:404});
    // Heart rate and route from the watch when Intervals.icu has none. A done
    // activity barely changes: kept 6 hours, and any change the user makes
    // (sync with new data, edit, delete) starts a new cache version. A failure
    // is answered as it is and not kept.
    let failed=null;
    const detail=await cached(env,ctx,'activity-detail:'+id,async()=>{
      const response=await activityDetail(request,env,id,true);
      if(!response.ok){failed=response;throw new Error('activity detail');}
      return withWatch(env,await response.json(),id,await watchOptions(env));
    },{ttl:6*3600}).catch(error=>{if(failed)return null;throw error;});
    if(!detail)return failed;
    return Response.json(detail,{headers:{'Cache-Control':'private, no-store'}});
  }
  // A workout from the watch (Apple Health, Google Health) or Wahoo: summary, curves, zones, route.
  if(url.pathname==='/app/api/activity-detail/watch'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    const source=url.searchParams.get('source'),id=url.searchParams.get('id');
    const detail=await (source==='wahoo'?wahooDetail(env,{id,...await watchOptions(env)}):watchDetail(env,{source,id,...await watchOptions(env)})).catch(error=>{console.error('Watch detail failed',error.message);return null;});
    if(!detail)return Response.json({message:L('Aktivita není v tvé synchronizované historii.', 'The activity isn\'t in your synced history.')},{status:404});
    return Response.json(detail,{headers:{'Cache-Control':'private, no-store'}});
  }

  // "Minule vs dnes" of a done ride or run (activity-compare.js).
  if(url.pathname==='/app/api/activity-compare'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    return activityCompareRoute(env,ctx,url);
  }
  // "Splnění plánu" of a done ride, run or gym day (plan-compliance-route.js).
  if(url.pathname==='/app/api/plan-compliance'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    return planComplianceRoute(env,ctx,url);
  }

  // The coach's sentence on the app's Today, Training and Food screens
  // (screen-texts.js): written by the AI from the screen's own data once a
  // day, else the screen's rule-based text.
  if(url.pathname==='/app/api/coach-text'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    const screen=String(url.searchParams.get('screen')||'');
    if(!SCREENS.includes(screen))return Response.json({message:L('Neznámá obrazovka.', 'Unknown screen.')},{status:400});
    const path={today:'/app/api/today',training:'/app/api/training',food:'/app/api/food-today'}[screen];
    const kept=session.user?.id!=null?recentScreen(session.user.id,path)||await cachedOnly(env,'screen:'+path).catch(()=>null):null;
    const screenData=()=>kept?Promise.resolve(kept):handleDashboardApi(new Request(url.origin+path,{headers:request.headers}),env,ctx,new URL(url.origin+path),session).then(r=>r.ok?r.json():null).catch(()=>null);
    // The screen's data plus what only the coach reads (long-term facts, Training's readiness).
    // Today's text knows the local time, so late in the evening it says to wind down or go to bed (screen-texts.js todayFacts).
    const load=()=>Promise.all([screenData(),coachTextExtras(env,ctx,internalAuth,screen).catch(()=>({}))]).then(([data,extra])=>data?{...data,...extra,...(screen==='today'?{clock:localNow().slice(11,16)}:{})}:data);
    try{return Response.json({...await screenText(env,{screen,load,later:work=>ctx.waitUntil(work)}),paywall:paywallOn(env)},{headers:{'Cache-Control':'no-store'}});}
    catch(error){return Response.json({status:'error',message:error.message},{status:500});}
  }

  // Everything the native app's Today screen shows, in one response (app-today.js).
  if(url.pathname==='/app/api/today'&&request.method==='GET'){
    try{
      const requested=url.searchParams.get('date'),date=validTrainingDay(requested)&&requested<=localToday()?requested:localToday();
      // A part that fails leaves its card empty; the log says which one and why.
      // The app marks the card of a part that failed instead of showing it empty (unavailable).
      const failed=new Set();
      const missing=(path,why)=>{const part=path.split('?')[0];failed.add(part);console.warn(JSON.stringify({today_part_failed:part,why:String(why).slice(0,200)}));return {};};
      const answer=(path,r)=>r.ok?r.json():missing(path,'HTTP '+r.status);
      // part: the name a failure is reported under when it is not the path's own.
      const read=(path,part=path)=>app.fetch(new Request('https://internal'+path,{headers:internalAuth}),env,ctx).then(r=>answer(part,r)).catch(error=>missing(part,error?.message||error));
      const api=path=>handleDashboardApi(new Request(url.origin+path,{headers:request.headers}),env,ctx,new URL(url.origin+path),session).then(r=>answer(path,r)).catch(error=>missing(path,error?.message||error));
      const from=shiftDate(date,-30),to=shiftDate(date,1),isToday=date===localToday();
      // The active training plan, today's plan proposal and the connection check start with the rest.
      const syncing=syncedPlans(env).catch(()=>({}));
      // The coach's morning edit of a gym day no longer rewrites it unasked (training audit 2026-12-18 point 6); the app asks for it as a suggestion to apply or keep (GET /app/api/gym/morning, gym-morning.js).
      // Days to come written in another language are rebuilt in this one (gym-language.js).
      if(isToday&&ctx?.waitUntil)ctx.waitUntil(relocalizeGymPlans(env,{build:buildStrengthContext}).then(r=>{if(r.rebuilt){console.log(JSON.stringify({gym_relocalized:r.rebuilt}));return Promise.all([...SCREEN_PATHS].map(path=>forgetCached(env,'screen:'+path)));}}).catch(error=>console.error('Gym relocalize failed',error.message)));
      const planWeekLeft={};
      const proposing=syncing.then(p=>isToday&&p.active?planProposal(env,ctx,planWeekLeft).catch(()=>null):null);
      // A key workout of the calendar missed this week (missed-workout.js): this week's calendar and what was let go.
      const missedUrl=url.origin+'/app/api/training/calendar?start='+[mondayOfDate(date),shiftDate(date,-3)].sort()[0]+'&end='+shiftDate(mondayOfDate(date),7),missedReading=isToday?Promise.all([handleDashboardApi(new Request(missedUrl,{headers:request.headers}),env,ctx,new URL(missedUrl),session).then(r=>r.ok?r.json():null),missedDecisions(env.DB)]).catch(error=>{console.warn('Missed workout not read',error?.message);return null;}):null;
      // A gym plan alone: its sessions this week less the gym days already logged (one read of this week).
      const gymDays=syncing.then(p=>isToday&&!p.active&&p.gym?env.DB.prepare("SELECT COUNT(DISTINCT workout_date) AS n FROM strength_sets WHERE user_id=? AND workout_date>=? AND workout_date<=?").bind(env.USER_ID,mondayOfDate(date),date).first().then(r=>Number(r?.n)||0).catch(()=>null):null);
      const checking=connectionStatus(env).catch(()=>null);
      // The journal for the morning advice below: after the rest it was two database trips of its own.
      const journaling=isToday?journalForCoach(env.DB,date).catch(()=>null):null;
      // Today only: yesterday's sessions and tomorrow's plan for "Regenerace na dnes" (recovery-today.js).
      const [daily,health,fitness,sleep,fluids,weight,coaches,profile,place,gym,yesterday,tomorrow,savedRecovery,checkin,synced,proposal,status,recoveryLess,training,risks,gymDone,feeling,signs]=await Promise.all([
        read('/analysis/daily?date='+date),googleHealthFor(env,ctx,date).catch(error=>missing('google-health',error?.message||error)),
        // {} is a failed read (a fitness read shared with another request reports nothing here).
        cached(env,ctx,'fitness:90',()=>api('/app/api/fitness?days=90')).then(f=>Object.keys(f||{}).length||failed.has('/app/api/fitness')?f:missing('/app/api/fitness','empty')).catch(error=>missing('/app/api/fitness',error?.message||error)),
        read('/health/sleep?start='+from+'&end='+to).then(d=>Object.keys(d).length?intervalsSleep(env,ctx,d,from,to):d).catch(error=>missing('/health/sleep',error?.message||error)),
        api('/app/api/fluids?date='+date),read('/health/weight'),api('/app/api/coaches?date='+date),dashboardProfile(env).catch(()=>null),
        todayPlace(env,ctx,date),trainingGymPlans(env,isToday?shiftDate(date,-1):date,isToday?shiftDate(date,1):date).catch(error=>missing('gym-plans',error?.message||error)),
        isToday?read('/analysis/daily?date='+shiftDate(date,-1),'recovery'):null,isToday?read('/analysis/daily?date='+shiftDate(date,1),'recovery'):null,
        listRecovery(env.DB,{from:date,to:date}).catch(error=>{missing('recovery',error?.message||error);return [];}),readinessCheckin(env.DB,date).catch(()=>null),
        syncing,proposing,checking,
        isToday?lessKinds(env.DB,env.USER_ID).catch(()=>[]):[],
        isToday?loadTrainingDoses(env.DB).catch(()=>null):null,
        isToday?saunaRisks(env.DB,date).catch(()=>({})):{},
        gymDays,
        // The morning answer (fresh, normal, tired) for Today's question: checkin above is only Sick from the Journal.
        isToday?feelingOf(env.DB,date).catch(()=>null):null,
        bedtimeSigns(env.DB,date).catch(()=>null)
      ]);
      // The active training plan in one line (training-plans.js), with its sessions left this week.
      const active=synced.active??synced.gym,summary=active?planSummary(active,date):null;
      const sessionsLeft=synced.active?planWeekLeft.left:gymDone!=null&&summary?.perWeek?Math.max(0,summary.perWeek-gymDone):null;
      // A yellow or red morning offers to ease today's hard session of the plan (planEaseCheck), once a day.
      let asked=proposal;
      if(isToday&&synced.active&&synced.active.easeChecked!==date&&!synced.active.pauseFrom&&!synced.active.proposal){
        const readiness=readinessFor({date,google:health?.wellness||[],intervals:fitness?.wellness||[],sessions:sleep?.sessions||[],profile:profile||{},checkin});
        const legSets=await cached(env,ctx,'leg-sets:'+date,()=>recentLegSets(env.DB,date));
        if(['yellow','red'].includes(readiness?.zone)||legSets>=HARD_LEG_SETS){const ease=await planEaseCheck(env,ctx,date,readiness,legSets).catch(()=>null);if(ease&&!asked)asked=ease;}
      }
      const trainingPlan=summary?.started?{name:summary.name,week:summary.week,weeksCount:summary.weeksCount,phaseLabel:summary.phaseLabel,raceDate:summary.raceDate,paused:summary.paused,canUndo:Boolean(active.undo),...(Number.isInteger(sessionsLeft)&&!summary.paused?{sessionsLeft}:{}),proposal:asked?{type:asked.type,title:asked.title,text:asked.text,options:asked.options,days:asked.days||null,button:asked.button,...(asked.headline?{headline:asked.headline,keep:asked.keep}:{}),...(asked.chart?{chart:asked.chart}:{})}:null}:null;
      // Connected services that need the user (access refused, Google permissions missing), shown at the top of Today.
      const problems=connectionProblems(status);
      if(date===localToday()&&profile)ctx.waitUntil(lockReadiness(env.DB,{date,health,fitness,sleep,profile}).catch(()=>false));
      // The morning push's advice (push.js), so Today's coach card says the same.
      // A failed context still keeps the athlete's status, so a paused athlete never sees a hard day.
      const morning=isToday?await Promise.all([getAthleteState(env.DB).catch(()=>null),morningContext(env,{date,health,fitness,sleep,profile,doses:training,tomorrowDaily:tomorrow,journal:journaling}).catch(()=>({tomorrow:[],context:null}))])
        .then(([state,m])=>({...m,athleteState:state?.status||null,tired:state?.tired||null,eased:state?.eased||null,stateRow:state,context:m.context?{...m.context,memories:usedMemories(state)}:null})).catch(()=>null):null;
      applyEnergyBudget(daily,profile,health);
      const body=withRecoveryTime(buildToday({date,hour:date===localToday()?localHour():null,training:todayRecovery(training,{today:date,gym}),daily,health,fitness,sleep,fluids,weight,coaches,profile:profile||{},nightSigns:signs,connectionProblems:problems,dataSources:dataSources(status),location:place.location,forecast:place.forecast,gym:gym[date]||null,checkin,feeling,trainingPlan,
        recovery:{yesterday:yesterday?.training||{},tomorrow:tomorrow?tomorrow.training||{}:null,gym,saved:savedRecovery,less:recoveryLess,risks},unavailable:todayUnavailable(failed),morning}),training,morning?.athleteState);
      // "Unavený" in the morning: the coach asks again before the session (coach-push.js tiredCheck).
      if(isToday){const tired=tiredCheck({date,feeling,tired:morning?.tired,eased:morning?.eased,sessions:body.plan,now:localNow().slice(11,16),zone:body.readiness?.zone,target:body.strain?.target,history:fitness?.activities||[]});if(tired)body.tiredCheck=tired;}
      // The short warm-up before and stretching after a ride, run or swim (sport-routines.js).
      if(isToday){const routines=await todayRoutines(env.DB,{plan:body.plan,state:morning?.stateRow,checkin});if(!routines)body.routinesUnread=true;else if(Object.keys(routines).length)body.sportRoutines=routines;}
      // Back from Sick: "Easing back in" and, after today's session, how it felt (illness-return.js).
      if(isToday){const back=illnessReturn(morning?.stateRow,date,{trained:(body.plan||[]).some(i=>i.kind==='workout'&&i.done)});if(back)body.illnessReturn=back;}
      const missedRead=await missedReading;
      // Sick, injured or resting: nothing to catch up on.
      if(missedRead?.[0]?.days&&trainingPlan?.proposal?.type!=='missed'&&(morning?.athleteState||'active')==='active'){
        const red=readinessFor({date,google:health?.wellness||[],intervals:fitness?.wellness||[],sessions:sleep?.sessions||[],profile:profile||{},checkin})?.zone==='red';
        const found=missedWorkout({days:missedRead[0].days,today:date,decided:missedRead[1],red,sets:training?.history||[]});
        if(found?.again)await offerSwap(env.DB,found.date,found.suggest,missedRead[1]).catch(error=>console.error('Swap offer not saved',error.message));
        const missedOne=missedWorkoutView(found,date);
        if(missedOne)body.missedWorkout=missedOne;
      }
      // "Did you play?": yesterday's practice or match of the week plan that nothing recorded (only for an athlete with other sports).
      if(isToday&&profile?.otherSports?.length){const day=shiftDate(date,-1),played=playedCheck((await getWeekPlan(env.DB,day,{calendar:false}).catch(()=>null))?.events,day,yesterday?.training?.completed||[]);if(played)body.played=played;}
      keepUsualWake(env,ctx,date,profile,body.tonight);
      // The day's decision (day-decision.js) for the parts that load on their own: Activity of the day, the coach on Training.
      // Saved before the answer: the app asks for Activity of the day right after Today.
      if(body.day)await saveDayDecision(env.DB,env.USER_ID,body.day).catch(error=>console.error('Day decision save failed',error.message));
      // Today's strain target, for the strain detail's last 30 days (strain-targets.js).
      if(isToday&&body.strain?.target)ctx.waitUntil(saveStrainTarget(env.DB,date,body.strain.target).catch(error=>console.error('Strain target save failed',error.message)));
      // Today's row of the food history (nutrition-days.js), after the answer.
      if(isToday&&body.nutrition?.target!=null)ctx.waitUntil(saveNutritionDay(env.DB,nutritionDayOfToday(date,body.nutrition),date).catch(error=>console.error('Nutrition day save failed',error.message)));
      return Response.json(body,{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:500})}
  }

  // Meals with chosen cook days (cook-plan.js): true when these days were planned that way.
  const cooksByDay=(profile,household)=>Boolean(household?.cookDays||cleanCookDays(profile?.cookDays));
  // What the app shows of the plan's setup; days: null until the user chose them ("Finish setup").
  const cookSetup=(profile,household)=>({days:household?.cookDays||cleanCookDays(profile?.cookDays),moves:cleanCookMoves(household?household.cookMoves:profile?.cookMoves),meals:profile?.recipeMeals??null});
  // Throws when the profile can't be read: nothing is planned rather than a meal somebody can't eat.
  const planByCookDays=async(env,profile,household,index,days)=>planCooking({env,central:env.RAW_DB||env.DB,index,profile:await planningProfile(env.DB,env.USER_ID,profile),household,avoid:avoidOf(request),days,
    region:profile?.foodRegion||(lang()==='en'?'intl':'cz'),save:saveMealPlan,saveShared:saveHouseholdMealPlan});
  // undefined when it can't be read: then nothing is planned, as the others' "I don't eat" is unknown.
  const householdOf=env=>getUserHouseholdContext(env.RAW_DB||env.DB,env.USER_ID).catch(error=>{console.error('Household read failed',error.message);return undefined;});
  // The recipes of the day's open meals: the user's diet, "I don't eat" and marks.
  async function suggestRecipes(env,built,profile,date,hard=false,training=null,giFriendly=false){
    const index=env.FOOD_CATALOG_R2?await recipeIndex(env.FOOD_CATALOG_R2):null;
    if(!index)return;
    // Throws when the profile can't be read: no recipes rather than recipes without "I don't eat".
    profile=await planningProfile(env.DB,env.USER_ID,profile);
    const often=profile?.cookOften||'twice',start=cookPeriod(date,often).start;
    const [marks,stored]=await Promise.all([recipeMarks(env.DB,env.USER_ID),mealPlan(env.DB,env.USER_ID,start)]);
    const style=profile?.dietStyle;
    const fresh=planMeals(index,built,{diet:profile?.dietEating||null,exclude:cleanAvoid(profile?.dietAvoid).join(','),keto:style==='keto',lowerCarb:style==='lower_carb',giFriendly,region:profile?.foodRegion||(lang()==='en'?'intl':'cz'),marks,seed:`${env.USER_ID}`,meals:profile?.recipeMeals??null,date,often,stored,hard,training});
    // The period's first picks stay for its other days (meal-plan.js).
    if(Object.keys(fresh).length)await saveMealPlan(env.DB,env.USER_ID,start,fresh).catch(error=>console.error('Meal plan save failed',error.message));
  }

  // The native app's Food screen (app-food.js): the day's food log against the
  // same target as Today (energy budget), with water.
  // "Skip this week" (food version): this week plans maintenance; skip false plans the goal again.
  if(url.pathname==='/app/api/food-skip-week'&&request.method==='POST'){
    if(!recipesOn(env))return Response.json({error:'not_found'},{status:404});
    const body=await request.json().catch(()=>({}));
    const week=body?.skip===true?skipMonday(localToday()):'';
    await env.DB.prepare("UPDATE dashboard_profile SET profile_json=json_set(profile_json,'$.deficitSkipWeek',?) WHERE user_id=? AND id=1").bind(week,env.USER_ID).run();
    return Response.json({status:'ok',skipWeek:Boolean(week)});
  }
  if(url.pathname==='/app/api/food-today'&&request.method==='GET'){
    try{
      // Up to two weeks ahead: meals planned or copied into the coming days.
      const requested=url.searchParams.get('date'),date=validTrainingDay(requested)&&requested<=shiftDate(localToday(),14)?requested:localToday();
      const read=path=>app.fetch(new Request('https://internal'+path,{headers:internalAuth}),env,ctx).then(r=>r.ok?r.json():{}).catch(()=>({}));
      const api=path=>handleDashboardApi(new Request(url.origin+path,{headers:request.headers}),env,ctx,new URL(url.origin+path),session).then(r=>r.ok?r.json():{}).catch(()=>({}));
      // Today's forecast (cached, as on Today) for the Pití card's heat hint.
      const [daily,food,fluids,health,profile,place]=await Promise.all([
        read('/analysis/daily?date='+date),read('/food/log?date='+date),api('/app/api/fluids?date='+date),
        // A day ahead has no measured movement yet: the Google Health read
        // (91 days of values and a month of steps) would only slow it down.
        date>localToday()?{}:googleHealthFor(env,ctx,date).catch(()=>({})),dashboardProfile(env).catch(()=>null),
        date===localToday()?todayPlace(env,ctx,date):{forecast:null}
      ]);
      applyEnergyBudget(daily,profile,health);
      const built=buildFood({date,hour:date===localToday()?localHour():null,daily,food,fluids,slots:profile?.meals,forecast:place.forecast});
      // The food version (Close testers, RECIPES_ENABLED): a recipe for each main meal still ahead (meal-plan.js).
      // The day's workouts between the meals, a session without a time at its usual time (food-workouts.js).
      if(recipesOn(env)){
        // The experience by sport caps the carbs per hour of a ride or run cell, as on the workout card.
        const setup=await env.DB.prepare('SELECT training_json FROM user_setup WHERE user_id=?').bind(env.USER_ID).first().catch(()=>null);
        let levels={};try{levels=JSON.parse(setup?.training_json||'{}').experienceBySport||{};}catch{}
        built.workouts=await foodWorkouts(date,daily?.training,()=>workoutHistory(env.DB,env.USER_ID,date),levels).catch(()=>[]);
      }
      const carbLoad=daily?.nutrition?.calorieBreakdown?.carbLoad||null;
      if(recipesOn(env)&&carbLoad)built.carbLoad=carbLoad;
      // The longest one names the reason of a bigger portion.
      const longest=(built.workouts||[]).filter(w=>w.status!=='missed').sort((a,b)=>(b.minutes||0)-(a.minutes||0))[0]||null;
      const planFailed=error=>{if(error.code==='check_avoid')built.avoidCheck=true;else console.error('Meal plan failed',error.message);};
      const household=recipesOn(env)?await householdOf(env):null;
      if(household===undefined){/* no plan */}else if(recipesOn(env)&&date>=localToday()&&cooksByDay(profile,household)){
        const index=env.FOOD_CATALOG_R2?await recipeIndex(env.FOOD_CATALOG_R2).catch(()=>null):null;
        await planByCookDays(env,profile,household,index,[{built,today:localToday(),hard:Boolean(daily?.nutrition?.calorieBreakdown?.hardDay),training:longest,giFriendly:Boolean(carbLoad&&!carbLoad.suppressedByDiet)}]).catch(planFailed);
      }else if(recipesOn(env)&&date>=localToday())await suggestRecipes(env,built,profile,date,Boolean(daily?.nutrition?.calorieBreakdown?.hardDay),longest,Boolean(carbLoad&&!carbLoad.suppressedByDiet)).catch(planFailed);
      // How many people the user cooks for (Settings → Meals; the recipe's servings).
      if(recipesOn(env)){built.household=profile?.household||1;built.cooking=cookSetup(profile,household);}
      // Food version: why the plan holds back (W1 to W3, deficit-guard.js) and "Skip this week" for a losing goal.
      if(recipesOn(env)){
        const b=daily?.nutrition?.calorieBreakdown||{},stop=b.deficitStop||null;
        built.plan={note:planNote(stop==='sick'&&!Number(b.goalDeficit)&&!daily?.nutrition?.ownRaisedSick?null:stop,Boolean((b.floorApplied&&Number(b.goalDeficit)>0)||daily?.nutrition?.ownBelowFloor),L),...(Number(b.goalDeficit)>0&&(!stop||stop==='skip')?{skipWeek:stop==='skip'}:{})};
      }
      // Up to three nutrients a Pro account pinned under the macros (micronutrients.js).
      const [pro,favorites]=await Promise.all([isPro(env),nutrientFavorites(env.DB,env.USER_ID??env.DB.userId)]);
      if(pro&&favorites.length){const items=buildNutrients({days:[{date,food}],profile,kcalTarget:built.target,pro}).items;built.nutrients=favorites.map(k=>items.find(i=>i.key===k)).filter(Boolean);}
      // The day's row of the food history (nutrition-days.js), after the answer.
      if(date===localToday())ctx.waitUntil(saveNutritionDay(env.DB,nutritionDayOf(built),localToday()).catch(error=>console.error('Nutrition day save failed',error.message)));
      return Response.json(built,{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:500})}
  }

  // Seven-day meal plan in one D1-efficient pass (food version, RECIPES_ENABLED):
  // reads profile, marks, setup, index and distinct cooking periods once, and
  // batches health_datapoints/food_logs via readDaysTogether.
  if(url.pathname==='/app/api/food/week-plan'&&request.method==='GET'){
    if(!recipesOn(env))return Response.json({message:L('Nenalezeno.', 'Not found.')},{status:404});
    const today=localToday(),requested=url.searchParams.get('date');
    const start=validTrainingDay(requested)&&requested>=shiftDate(today,-6)&&requested<=shiftDate(today,14)?requested:today;
    const dates=Array.from({length:7},(_,i)=>shiftDate(start,i));
    const together=readDaysTogether(env.DB,env.USER_ID,shiftDate(start,-1),shiftDate(start,9),dayStartUtc);
    try{
      const read=path=>app.fetch(new Request('https://internal'+path,{headers:internalAuth}),env,ctx).then(r=>r.ok?r.json():{}).catch(()=>({}));
      const [profile,setup,library,marks,health,household]=await Promise.all([
        dashboardProfile(env).catch(()=>null),
        env.DB.prepare('SELECT training_json FROM user_setup WHERE user_id=?').bind(env.USER_ID).first().catch(()=>null),
        env.FOOD_CATALOG_R2?recipeIndex(env.FOOD_CATALOG_R2).catch(()=>null):null,
        recipeMarks(env.DB,env.USER_ID),
        dates.includes(today)?googleHealthFor(env,ctx,today).catch(()=>({})):Promise.resolve({}),
        householdOf(env)
      ]);
      let levels={};try{levels=JSON.parse(setup?.training_json||'{}').experienceBySport||{};}catch{}
      const byCookDays=household!==undefined&&cooksByDay(profile,household),toPlan=[];
      // The profile or the household can't be read: the week comes without recipes, never with recipes that ignore "I don't eat".
      let index=household===undefined?null:library,eater=profile,avoidCheck=false;
      const planFailed=error=>{if(error.code==='check_avoid')avoidCheck=true;else console.error('Meal plan failed',error.message);};
      if(index&&!byCookDays)try{eater=await planningProfile(env.DB,env.USER_ID,profile);}catch(error){index=null;planFailed(error);}
      const often=profile?.cookOften||'twice',style=profile?.dietStyle;
      const periodStarts=byCookDays?[]:[...new Set(dates.map(d=>cookPeriod(d,often).start))];
      const storedEntries=await Promise.all(periodStarts.map(async s=>[s,await mealPlan(env.DB,env.USER_ID,s)]));
      const storedByPeriod=new Map(storedEntries),freshByPeriod=new Map();
      let historyCache=null;
      const cachedHistory=()=>{if(!historyCache)historyCache=workoutHistory(env.DB,env.USER_ID,start).catch(()=>[]);return historyCache;};
      const rawDays=await mapLimit(dates,3,async date=>{
        const [daily,food]=await Promise.all([read('/analysis/daily?date='+date),read('/food/log?date='+date)]);
        return {date,daily,food};
      });
      const days=[];
      for(const {date,daily,food} of rawDays){
        applyEnergyBudget(daily,profile,date===today?health:{});
        const built=buildFood({date,hour:date===today?localHour():null,daily,food,fluids:{},slots:profile?.meals});
        built.workouts=await foodWorkouts(date,daily?.training,cachedHistory,levels).catch(()=>[]);
        const b=daily?.nutrition?.calorieBreakdown||{},carbLoad=b.carbLoad||null;
        if(carbLoad)built.carbLoad=carbLoad;
        if(byCookDays){
          const longest=(built.workouts||[]).filter(w=>w.status!=='missed').sort((a,b)=>(b.minutes||0)-(a.minutes||0))[0]||null;
          toPlan.push({built,today,hard:Boolean(b.hardDay),training:longest,giFriendly:Boolean(carbLoad&&!carbLoad.suppressedByDiet)});
        }else if(index&&date>=today){
          const pStart=cookPeriod(date,often).start,stored=storedByPeriod.get(pStart)||{};
          const longest=(built.workouts||[]).filter(w=>w.status!=='missed').sort((a,b)=>(b.minutes||0)-(a.minutes||0))[0]||null;
          const fresh=planMeals(index,built,{diet:eater?.dietEating||null,exclude:cleanAvoid(eater?.dietAvoid).join(','),keto:style==='keto',lowerCarb:style==='lower_carb',giFriendly:Boolean(carbLoad&&!carbLoad.suppressedByDiet),region:profile?.foodRegion||(lang()==='en'?'intl':'cz'),marks,seed:`${env.USER_ID}`,meals:profile?.recipeMeals??null,date,often,stored,hard:Boolean(b.hardDay),training:longest});
          if(Object.keys(fresh).length){
            storedByPeriod.set(pStart,{...stored,...fresh});
            freshByPeriod.set(pStart,{...(freshByPeriod.get(pStart)||{}),...fresh});
          }
        }
        built.household=profile?.household||1;
        const stop=b.deficitStop||null;
        built.plan={note:planNote(stop==='sick'&&!Number(b.goalDeficit)&&!daily?.nutrition?.ownRaisedSick?null:stop,Boolean((b.floorApplied&&Number(b.goalDeficit)>0)||daily?.nutrition?.ownBelowFloor),L),...(Number(b.goalDeficit)>0&&(!stop||stop==='skip')?{skipWeek:stop==='skip'}:{})};
        days.push(built);
      }
      if(byCookDays)await planByCookDays(env,profile,household,index,toPlan).catch(planFailed);
      await Promise.all([...freshByPeriod.entries()].map(([pStart,picks])=>saveMealPlan(env.DB,env.USER_ID,pStart,picks).catch(error=>console.error('Meal plan save failed',error.message))));
      return Response.json({status:'ok',start,household:profile?.household||1,cooking:cookSetup(profile,household),...(avoidCheck?{avoidCheck}:{}),days},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:500});}
    finally{together();}
  }

  // The Calories detail and Food's month rings (nutrition-days.js): 30 days
  // to a year of eaten against each day's kept target, in two reads.
  if(url.pathname==='/app/api/food/history'&&request.method==='GET'){
    try{
      const today=localToday(),days=HISTORY_DAYS.includes(Number(url.searchParams.get('days')))?Number(url.searchParams.get('days')):30;
      // Today is measured against the target the screens show; its stored row keeps the day's own.
      const [{stored,eaten},daily]=await Promise.all([loadFoodHistory(env.DB,shiftDate(today,1-days),today),
        hasWeekChange(today)?app.fetch(new Request('https://internal/analysis/daily?date='+today,{headers:internalAuth}),env,ctx).then(r=>r.ok?r.json():null).catch(()=>null):null]);
      return Response.json(buildFoodHistory({today,days,stored:withTodaysChange(stored,today,withWeekChange(daily,today)?.nutrition),eaten}),{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:500})}
  }

  // Týdenní kalorie (app-food-week.js): Monday to Sunday of the given day's
  // week, each day with the Food screen's own target and what was eaten.
  if(url.pathname==='/app/api/food/week'&&request.method==='GET'){
    try{
      const requested=url.searchParams.get('date'),today=localToday(),start=mondayOfDate(validTrainingDay(requested)?requested:today);
      const dates=Array.from({length:7},(_,i)=>shiftDate(start,i));
      const read=path=>app.fetch(new Request('https://internal'+path,{headers:internalAuth}),env,ctx).then(r=>r.ok?r.json():null).catch(()=>null);
      const api=path=>handleDashboardApi(new Request(url.origin+path,{headers:request.headers}),env,ctx,new URL(url.origin+path),session).then(r=>r.ok?r.json():null).catch(()=>null);
      // One Google Health read covers the week up to today, as on /app/api/week;
      // in this week it is the Food screen's own read of today, so today's
      // target matches it. A week ahead has nothing measured and reads none.
      let shared=true;const failed=()=>{shared=false;return null};
      const [profile,health]=await Promise.all([dashboardProfile(env).catch(failed),
        dates[0]<=today?googleHealthFor(env,ctx,dates[6]<today?dates[6]:today).catch(failed):null]);
      const healthToday=dates.includes(today)?health:null;
      const day=async date=>{
        // The day's drinks with the same goal as on Food; a day ahead has none yet.
        const [analysis,food,drinks]=await Promise.all([read('/analysis/daily?date='+date),read('/food/log?date='+date),date>today?{}:api('/app/api/fluids?date='+date)]);
        const daily=analysis||{};
        applyEnergyBudget(daily,profile,date===today?healthToday:{today:health?.wellness?.find(w=>w.id===date)||{}});
        const built=buildFood({date,daily,food:food||{},fluids:drinks||{},ownTarget:true});
        // A day with nothing logged is "nezapsáno", not 0 kcal (app-food-week.js).
        // A day with a part that could not be read is not kept in the cache.
        return {...weekDay(built),...(analysis&&food&&drinks&&shared?{}:{degraded:true})};
      };
      // Days gone by are cached until the user changes something (the cache version).
      const days=await mapLimit(dates,3,date=>date<today?cached(env,ctx,'food-week-day2:'+date,()=>day(date),{ttl:600}):day(date));
      // Whether the week may take anything off a day (weekKeepsTargets): read once for all seven.
      const floor=Math.min(...days.map(d=>d.minimum).filter(v=>v>0));
      const [state,trend,loggedKcal,training,planRaces]=Number.isFinite(floor)?await Promise.all([getAthleteState(env.DB).catch(()=>null),d1WeightTrend(env,today).catch(()=>null),
        loggedKcalRead(env,today,7).catch(()=>null),daysKeepingFood(env,dates,profile).catch(()=>null),planRacesNear(env.DB,dates[6]).catch(()=>[])]):[];
      const known=Boolean(profile&&trend&&!trend.failed&&loggedKcal&&training);
      const keeps=date=>weekKeepsTargets({date,state,known,training:training?.has(date),goal:profile?.goal,age:profile?.age,skipWeek:profile?.deficitSkipWeek,eventDate:profile?.eventDate,planRaceDates:planRaces?.map(r=>r.date),
        weeklyRateKg:trend?.weeklyRateKg,samples:trend?.samples,weightKg:trend?.latestKg,loggedKcal,floor});
      return Response.json(buildFoodWeek({today,days,keeps}),{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:500})}
  }

  // The Živiny page (days=1 or 7) and one nutrient's detail (key=…). Without Pro
  // only fibre, sugar and salt carry values (micronutrients.js).
  if(url.pathname==='/app/api/food/nutrients'&&request.method==='GET'){
    try{
      const requested=url.searchParams.get('date'),date=validTrainingDay(requested)&&requested<=localToday()?requested:localToday();
      const key=url.searchParams.get('key'),span=key||url.searchParams.get('days')==='7'?7:1;
      const read=path=>app.fetch(new Request('https://internal'+path,{headers:internalAuth}),env,ctx).then(r=>r.ok?r.json():{}).catch(()=>({}));
      const [daily,profile,pro,favorites]=await Promise.all([read('/analysis/daily?date='+date),dashboardProfile(env).catch(()=>null),isPro(env),nutrientFavorites(env.DB,env.USER_ID??env.DB.userId)]);
      const days=await Promise.all(Array.from({length:span},(_,i)=>shiftDate(date,i-span+1)).map(async d=>({date:d,food:await read('/food/log?date='+d)})));
      const kcalTarget=numOrNull(withWeekChange(daily,date)?.nutrition?.calorieTarget),language=lang();
      if(key){
        if(!pro&&!FREE_KEYS.includes(key))return Response.json({message:L('Vitamíny a minerály jsou v Aurin Pro.', 'Vitamins and minerals are in Aurin Pro.')},{status:403});
        const detail=buildNutrientDetail({key,today:days.at(-1).food,week:days,profile,kcalTarget,pro,rich:(await microTop(env).catch(()=>({})))?.[key],language});
        return detail?Response.json({...detail,pro},{headers:{'Cache-Control':'no-store'}}):Response.json({message:'Unknown nutrient'},{status:404});
      }
      return Response.json({...buildNutrients({days,profile,kcalTarget,pro,language}),favorites},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:500})}
  }
  // One nutrient's History on its detail: 30 days to a year in one read of the food log.
  if(url.pathname==='/app/api/food/nutrients/history'&&request.method==='GET'){
    try{
      const key=url.searchParams.get('key'),today=localToday(),days=HISTORY_DAYS.includes(Number(url.searchParams.get('days')))?Number(url.searchParams.get('days')):30;
      if(!FREE_KEYS.includes(key)&&!await isPro(env))return Response.json({message:L('Vitamíny a minerály jsou v Aurin Pro.', 'Vitamins and minerals are in Aurin Pro.')},{status:403});
      const history=buildNutrientHistory({key,today,days,rows:await loadNutrientRows(env.DB,shiftDate(today,1-days),today)});
      return history?Response.json(history,{headers:{'Cache-Control':'no-store'}}):Response.json({message:'Unknown nutrient'},{status:404});
    }catch(error){return Response.json({message:error.message},{status:500})}
  }
  if(url.pathname==='/app/api/food/nutrients/favorites'&&request.method==='POST'){
    if(!await isPro(env))return Response.json({message:L('Vlastní živiny na Jídle jsou v Aurin Pro.', 'Your own nutrients on Food are in Aurin Pro.')},{status:403});
    const body=await request.json().catch(()=>({}));
    return Response.json({status:'ok',favorites:await saveNutrientFavorites(env.DB,env.USER_ID??env.DB.userId,body.favorites)});
  }

  // The native app's Health screen (app-health.js).
  if(url.pathname==='/app/api/health'&&request.method==='GET'){
    try{
      const requested=url.searchParams.get('date'),date=validTrainingDay(requested)&&requested<=localToday()?requested:localToday();
      const read=path=>app.fetch(new Request('https://internal'+path,{headers:internalAuth}),env,ctx).then(r=>r.ok?r.json():{}).catch(()=>({}));
      const api=path=>handleDashboardApi(new Request(url.origin+path,{headers:request.headers}),env,ctx,new URL(url.origin+path),session).then(r=>r.ok?r.json():{}).catch(()=>({}));
      const from=shiftDate(date,-30),to=shiftDate(date,1);
      const isToday=date===localToday();
      const [health,fitness,sleep,weight,profile,checkin,muscle,estimates,daily,gym,signs,pro]=await Promise.all([
        googleHealthFor(env,ctx,date).catch(()=>({})),
        cached(env,ctx,'fitness:90',()=>api('/app/api/fitness?days=90')).catch(()=>({})),
        read('/health/sleep?start='+from+'&end='+to).then(d=>Object.keys(d).length?intervalsSleep(env,ctx,d,from,to):d).catch(()=>({})),
        read('/health/weight'),dashboardProfile(env).catch(()=>null),readinessCheckin(env.DB,date).catch(()=>null),
        // Lean body mass (not muscle alone) from a scale through Apple Health.
        env.DB.prepare("SELECT sample_time,value_numeric FROM health_datapoints WHERE user_id=? AND data_type='lean-body-mass' AND record_role='primary' AND sample_time>=? ORDER BY sample_time LIMIT 400").bind(env.USER_ID,shiftDate(date,-60)).all().then(r=>r.results||[]).catch(()=>[]),
        // Aurin's own VO2max and Aurin age (own-vo2max-store.js): 98 days for the 3-month change, at most 98 rows.
        fitnessEstimatesSince(env.DB,env.USER_ID,shiftDate(date,-97)).then(rows=>rows.filter(r=>r.date<=date)).catch(()=>[]),
        // Today's done sessions, so tonight's need and bedtime are Today's (617 #3).
        isToday?read('/analysis/daily?date='+date):null,isToday?trainingGymPlans(env,date,date).then(g=>g?.[date]||null).catch(()=>null):null,bedtimeSigns(env.DB,date).catch(()=>null),
        // Aurin age is an Aurin Pro feature, so the server gives it only to Pro (B6): the app locking it is not enough.
        isPro(env)
      ]);
      if(isToday&&profile)ctx.waitUntil(lockReadiness(env.DB,{date,health,fitness,sleep,profile}).catch(()=>false));
      const body=buildHealth({date,hour:isToday?localHour():null,health,fitness,sleep,weight,profile:profile||{},nightSigns:signs,checkin,muscle,daily,gym});
      // Only Aurin's estimate, never the watch's (T-SCI-1); null until the daily job has a row.
      body.vo2max=vo2maxView({rows:estimates,age:profileAge(profile,date),sex:profile?.sex});
      body.aurinAge=pro?aurinAgeView({rows:withNorm(estimates,fitnessNormOf(profile)),age:profileAge(profile,date),norm:fitnessNormOf(profile)}):null;
      keepUsualWake(env,ctx,date,profile,body.sleep?.tonight);
      return Response.json(body,{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:500})}
  }

  // A Health detail chart (health-series.js, DATA-6): one metric over 30 days,
  // 3, 6 or 12 months with the usual band and state per point, loaded when the
  // detail opens so /app/api/health stays light. Kept two minutes (a sync bumps
  // the cache version). vo2max and aurinAge come from the daily estimates,
  // weight from the weighings.
  if(url.pathname==='/app/api/health/series'&&request.method==='GET'){
    try{
      const metric=url.searchParams.get('metric'),range=url.searchParams.get('range')||'30d',date=localToday();
      if(!SERIES_RANGES[range]||!(SERIES_METRICS[metric]||metric==='vo2max'||metric==='aurinAge'||metric==='weight'))return Response.json({message:'Unknown metric or range'},{status:400});
      // Aurin age is Aurin Pro (B6): the server gives its series only to Pro, not just the app.
      if(metric==='aurinAge'&&!await isPro(env))return Response.json({message:L('Aurin Age je v Aurin Pro.','Aurin Age is in Aurin Pro.')},{status:403});
      const result=await cached(env,ctx,'health-series:'+metric+':'+range+':'+date,async()=>{
        if(metric==='vo2max'||metric==='aurinAge'){
          const [stored,profile]=await Promise.all([fitnessEstimatesSince(env.DB,env.USER_ID,shiftDate(date,-Math.max(SERIES_RANGES[range]+13,97)-1)),dashboardProfile(env).catch(()=>null)]);
          const norm=fitnessNormOf(profile),rows=withNorm(stored,norm);
          const view=metric==='vo2max'?vo2maxView({rows,age:profileAge(profile,date),sex:profile?.sex}):aurinAgeView({rows,age:profileAge(profile,date),norm});
          const {series,...rest}=view||{};
          return {status:'ok',metric,range,...(view?rest:{}),date,...(view?{estimateDate:view.date}:{}),weekly:SERIES_RANGES[range]>=91,...estimatePoints({rows,key:metric==='vo2max'?'vo2max':'compositeAge',days:SERIES_RANGES[range],date})};
        }
        const api=path=>handleDashboardApi(new Request(url.origin+path,{headers:request.headers}),env,ctx,new URL(url.origin+path),session).then(r=>r.ok?r.json():{}).catch(()=>({}));
        // Weight: the weighings Health reads too, with their trend (weight-trend.js).
        if(metric==='weight'){
          const weight=await api('/app/api/weight');
          return {...buildWeightSeries({records:weight.records,range,days:SERIES_RANGES[range],date}),...(weight.records?{}:{degraded:true})};
        }
        // Intervals.icu wellness reaches 90 days back (the cached read Health shares); a failed read is not kept.
        const fitness=SERIES_METRICS[metric].steps?{}:await cached(env,ctx,'fitness:90',()=>api('/app/api/fitness?days=90')).catch(()=>null);
        const rows=await seriesRows(env.DB,env.USER_ID,{metric,range,date,intervals:fitness?.wellness});
        const series=buildHealthSeries({metric,range,date,rows});
        return fitness===null||(fitness&&!SERIES_METRICS[metric].steps&&!Object.keys(fitness).length)?{...series,degraded:true}:series;
      },{ttl:120});
      return Response.json(result,{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:500})}
  }

  // Aurin age (health-estimates.js): the newest stored value, what makes it up,
  // the 90-day change and a year of daily values; at most 366 rows read.
  if(url.pathname==='/app/api/health/aurin-age'&&request.method==='GET'){
    try{
      // Aurin age is Aurin Pro (B6): the server gives it only to Pro, not just the app.
      if(!await isPro(env))return Response.json({message:L('Aurin Age je v Aurin Pro.','Aurin Age is in Aurin Pro.')},{status:403});
      const date=localToday();
      const [rows,profile]=await Promise.all([fitnessEstimatesSince(env.DB,env.USER_ID,shiftDate(date,-365)),dashboardProfile(env).catch(()=>null)]);
      const norm=fitnessNormOf(profile);
      return Response.json({status:'ok',aurinAge:aurinAgeView({rows:withNorm(rows,norm),age:profileAge(profile,date),norm})},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:500})}
  }

  // Today's day strip and month calendar (app-days.js): readiness, sleep,
  // strain and HRV per day, at most a month (31 days) and back to 90 days before today
  // (the 91 days of daily rows each day's 60-day baseline reads). The range
  // ending today shares Today's cached Google/Apple rows and is kept two
  // minutes as they are; a past one six hours (a sync of new data bumps the
  // cache version).
  if(url.pathname==='/app/api/days'&&request.method==='GET'){
    try{
      const today=localToday(),valid=v=>validTrainingDay(v);
      let end=valid(url.searchParams.get('end'))&&url.searchParams.get('end')<today?url.searchParams.get('end'):today;
      if(end<shiftDate(today,-90))end=shiftDate(today,-90);
      let start=valid(url.searchParams.get('start'))?url.searchParams.get('start'):shiftDate(end,-6);
      if(start>end)start=end;
      if(start<shiftDate(end,-(DAYS_MAX-1)))start=shiftDate(end,-(DAYS_MAX-1));
      const read=path=>app.fetch(new Request('https://internal'+path,{headers:internalAuth}),env,ctx).then(r=>r.ok?r.json():{}).catch(()=>({}));
      const api=path=>handleDashboardApi(new Request(url.origin+path,{headers:request.headers}),env,ctx,new URL(url.origin+path),session).then(r=>r.ok?r.json():{}).catch(()=>({}));
      const result=await cached(env,ctx,'days:'+start+':'+end+':'+today,async()=>{
        const from=shiftDate(start,-14),to=shiftDate(end,1);
        const [health,fitness,sleep,profile,checkin]=await Promise.all([
          googleHealthFor(env,ctx,end).catch(()=>({})),
          cached(env,ctx,'fitness:90',()=>api('/app/api/fitness?days=90')).catch(()=>({})),
          read('/health/sleep?start='+from+'&end='+to).then(d=>Object.keys(d).length?intervalsSleep(env,ctx,d,from,to):d).catch(()=>({})),
          dashboardProfile(env).catch(()=>null),
          end===today?readinessCheckin(env.DB,today).catch(()=>null):null
        ]);
        const days=buildDays({start,end,today,google:Array.isArray(health.wellness)?health.wellness:[],intervals:Array.isArray(fitness.wellness)?fitness.wellness:[],sessions:sleep.sessions,profile,checkin});
        // A failed read is not kept: the next open asks again.
        return Array.isArray(health.wellness)&&Object.keys(sleep||{}).length?days:{...days,degraded:true};
      },{ttl:end<today?CLOSED_DAY_TTL_SECONDS:120});
      // Each day's own strain target (strain-targets.js), read fresh: Today writes today's.
      const targets=await strainTargets(env.DB,result.start||start,result.end||end).catch(()=>({}));
      if(Array.isArray(result.days))result.days=result.days.map(d=>targets[d.date]?{...d,strainTarget:targets[d.date]}:d);
      return Response.json(result,{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:500})}
  }

  // The native app's Training screen (app-training.js): the week Monday to
  // Sunday and the coming week for the next session, cached for two minutes.
  if(url.pathname==='/app/api/training'&&request.method==='GET'){
    try{
      const date=localToday(),start=weekStart(date),end=shiftDate(date,7)>shiftDate(start,6)?shiftDate(date,7):shiftDate(start,6);
      const dates=[];for(let d=start;d<=end;d=shiftDate(d,1))dates.push(d);
      const read=path=>app.fetch(new Request('https://internal'+path,{headers:internalAuth}),env,ctx).then(r=>r.ok?r.json():{}).catch(()=>({}));
      const api=path=>handleDashboardApi(new Request(url.origin+path,{headers:request.headers}),env,ctx,new URL(url.origin+path),session).then(r=>r.ok?r.json():{}).catch(()=>({}));
      const [days,gym,health,fitness,insights,coaches,profiles,plans,gymSets,gymSince,athlete]=await Promise.all([
        cached(env,ctx,'training-days:'+start+':'+date,()=>mapLimit(dates,3,async d=>({date:d,daily:await read('/analysis/daily?date='+d)})),{ttl:120}),
        trainingGymPlans(env,start,end,{summary:true}).catch(()=>({})),
        googleHealthFor(env,ctx,date).catch(()=>({})),
        cached(env,ctx,'fitness:180',()=>api('/app/api/fitness?days=180')).catch(()=>({})),
        loadFitnessInsights(env.DB,date).catch(()=>({})),
        api('/app/api/coaches?date='+date),loadProfiles(env.DB,env.USER_ID).catch(()=>({saved:null,effective:null})),
        syncedPlans(env,date).catch(()=>({})),
        // Muscle load (workload-ratio.js): the gym's work sets of the last 98 days (the detail's trend rows), one read on idx_strength_sets_user_date.
        env.DB.prepare("SELECT workout_date,type,exercise,set_no,actual_kg,actual_reps,rpe FROM strength_sets WHERE user_id=? AND completed=1 AND type IN ('WORK','DROP') AND workout_date>=? AND workout_date<=?").bind(env.USER_ID,shiftDate(date,-(LOAD_HISTORY_DAYS-1)),date+'~').all().then(r=>r.results||[]).catch(()=>null),
        // The first gym day on record (one index seek), so a lifter back from a break is not learning again.
        env.DB.prepare("SELECT workout_date AS d FROM strength_sets WHERE user_id=? AND completed=1 ORDER BY workout_date LIMIT 1").bind(env.USER_ID).first().then(r=>r?.d?String(r.d).slice(0,10):null).catch(()=>null),
        // Sick, injured or on a break: the load advice adds no session (load-advice.js).
        getAthleteState(env.DB).catch(()=>null)
      ]);
      // A day that failed to load is not an empty day: the answer says so (coach-data-answers.js) and the next read tries again.
      const degraded=days.some(d=>!d.daily?.status);
      if(degraded)ctx.waitUntil(forgetCached(env,'training-days:'+start+':'+date));
      // Without a main race in the profile, the race of the running plan is the one Training counts down to.
      const planTemplate=plans.active&&getTemplate(plans.active.templateId),planRace=planTemplate?.race&&plans.active.raceDate>=date?{name:planTemplate.name,date:plans.active.raceDate}:null;
      // The saved profile says whether the athlete has set a focus yet ("Nastav si zaměření a cíle").
      // Hard sets per muscle group, the last 7 days against the 4 weeks before (Svaly → Hard sets, C1, app 1.1.2), from the same sets.
      return Response.json({...buildTraining({date,days,gym,health,fitness,insights,coaches,profile:profiles.effective||{},savedProfile:profiles.saved,planRace,gymSets,gymSince,athleteStatus:athlete?.status||'active'}),...(Array.isArray(gymSets)?{hardSets:hardSets(gymSets,date,gymSince)}:{}),...(degraded?{degraded:true}:{})},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:500})}
  }

  // Setup → What Aurin found (setup-found.js): after the import, the last 90 days in
  // numbers and when readiness comes. Read once per setup, cached a minute (the import may still add).
  if(url.pathname==='/app/api/setup/found'&&request.method==='GET'){
    try{
      const today=localToday(),from=shiftDate(today,-91),to=shiftDate(today,1);
      const result=await cached(env,ctx,'setup-found:'+today,async()=>{
        const read=path=>app.fetch(new Request('https://internal'+path,{headers:internalHeaders()}),env,ctx).then(r=>r.ok?r.json():{});
        const internal=path=>handleDashboardApi(new Request('https://internal'+path),env,ctx,new URL('https://internal'+path)).then(r=>r.ok?r.json():{});
        // Each read falls back to nothing, so the page shows what did come in.
        const [sleep,health,fitness,rows]=await Promise.all([
          read('/health/sleep?start='+from+'&end='+to).then(d=>Object.keys(d).length?intervalsSleep(env,ctx,d,from,to):d).catch(()=>({})),
          googleHealthFor(env,ctx,today).catch(()=>({})),
          // HRV and resting HR from Intervals.icu (Garmin and others), merged as Today does.
          cached(env,ctx,'fitness:90',()=>internal('/app/api/fitness?days=90')).catch(()=>({})),
          env.DB.prepare("SELECT source_family,external_id,start_time,end_time,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local','wahoo','google-wearables','apple-health') AND data_type IN ('activity','exercise') AND ((source_family IN ('intervals','local','wahoo') AND data_type='activity') OR (source_family IN ('google-wearables','apple-health') AND data_type='exercise')) AND (record_role IS NULL OR record_role!='duplicate') AND start_time>=? AND start_time<?").bind(env.USER_ID,from,to).all().then(r=>r.results||[]).catch(()=>[])
        ]);
        const wellness=fillWellness(Array.isArray(fitness?.wellness)?fitness.wellness:[],Array.isArray(health?.wellness)?health.wellness:[]);
        return buildFound({today,sessions:Array.isArray(sleep?.sessions)?sleep.sessions:[],wellness,activities:dedupeActivities(rows.map(activityFromRow))});
      },{ttl:60});
      return Response.json(result,{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({status:'error',message:error.message},{status:500})}
  }

  // Training → Your training grid: the days of one year with what was done (app-year.js),
  // built by the same calendar as the month (plans pair stubs and name their sport).
  // A failed read throws, so an empty year is never cached; cached 10 minutes.
  if(url.pathname==='/app/api/training/year'&&request.method==='GET'){
    try{
      const today=localToday(),asked=Number(url.searchParams.get('year')),thisYear=Number(today.slice(0,4));
      const year=Number.isInteger(asked)&&asked>=2000&&asked<=thisYear?asked:thisYear;
      const {start,end}=yearRange(year,today);
      const result=await cached(env,ctx,'training-year:'+year+':'+today,async()=>{
        const [rows,before,gymBefore,gym]=await Promise.all([
          env.DB.prepare("SELECT data_type,source_family,external_id,start_time,end_time,value_numeric,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local','wahoo','google-wearables','apple-health') AND data_type IN ('planned-workout','activity','exercise') AND ((source_family IN ('intervals','local','wahoo') AND data_type IN ('planned-workout','activity')) OR (source_family IN ('google-wearables','apple-health') AND data_type='exercise')) AND (record_role IS NULL OR record_role!='duplicate') AND start_time>=? AND start_time<? ORDER BY start_time").bind(env.USER_ID,shiftDate(start,-1),shiftDate(end,2)).all().then(r=>r.results||[]),
          // Older history (walks left out in hasHistory): the whole year is drawn.
          env.DB.prepare("SELECT data_type,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local','wahoo','google-wearables','apple-health') AND data_type IN ('activity','exercise') AND ((source_family IN ('intervals','local','wahoo') AND data_type='activity') OR (source_family IN ('google-wearables','apple-health') AND data_type='exercise')) AND (record_role IS NULL OR record_role!='duplicate') AND start_time<? ORDER BY start_time DESC LIMIT 30").bind(env.USER_ID,start).all().then(r=>r.results||[]),
          env.DB.prepare('SELECT 1 AS one FROM gym_plans WHERE user_id=? AND workout_date<? LIMIT 1').bind(env.USER_ID,start).first().catch(()=>null),
          trainingGymPlans(env,start,end)
        ]);
        const planned=rows.filter(r=>r.data_type==='planned-workout');
        const manual=await manualPairs(env.DB,env.USER_ID,planned.map(r=>r.external_id));
        const calendar=buildCalendar({start,end,today,gym,manual,planned,activities:rows.filter(r=>r.data_type==='activity'),google:rows.filter(r=>r.data_type==='exercise')});
        return buildYear({year,today,calendar,earlier:hasHistory(before)||!!gymBefore});
      },{ttl:600});
      return Response.json(result,{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({status:'error',message:error.message},{status:500})}
  }

  // Training → the day strip and the month: done and planned per day (app-calendar.js).
  if(url.pathname==='/app/api/training/calendar'&&request.method==='GET'){
    try{
      const today=localToday(),valid=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''));
      const start=valid(url.searchParams.get('start'))?url.searchParams.get('start'):shiftDate(today,-35);
      let end=valid(url.searchParams.get('end'))?url.searchParams.get('end'):shiftDate(today,14);
      if(end<start||end>shiftDate(start,92))end=shiftDate(start,92);
      const result=await cached(env,ctx,'training-calendar:'+start+':'+end+':'+today+':'+textLang(),async()=>{
        const rows=(await env.DB.prepare("SELECT data_type,source_family,external_id,start_time,end_time,value_numeric,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local','wahoo','google-wearables','apple-health') AND data_type IN ('planned-workout','activity','exercise') AND ((source_family IN ('intervals','local','wahoo') AND data_type IN ('planned-workout','activity')) OR (source_family IN ('google-wearables','apple-health') AND data_type='exercise')) AND start_time>=? AND start_time<? AND (record_role IS NULL OR record_role!='duplicate') ORDER BY start_time").bind(env.USER_ID,shiftDate(start,-1),shiftDate(end,2)).all().catch(()=>({results:[]}))).results||[];
        // Past gym plans too: one nothing was done for shows as missed.
        const planned=rows.filter(r=>r.data_type==='planned-workout');
        const activities=rows.filter(r=>r.data_type==='activity'),google=rows.filter(r=>r.data_type==='exercise');
        const [gym,manual,walkKcal]=await Promise.all([trainingGymPlans(env,start,end).catch(()=>({})),manualPairs(env.DB,env.USER_ID,planned.map(r=>r.external_id)),calendarWalkKcal(env,walkWindows({google}))]);
        return buildCalendar({start,end,today,gym,manual,planned,activities,google,walkKcal});
      },{ttl:120});
      return Response.json(result,{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({status:'error',message:error.message},{status:500})}
  }

  // Settings → Ikona aplikace: lifetime km, gym sessions and days in a row (app-milestones.js).
  if(url.pathname==='/app/api/milestones'&&request.method==='GET'){
    try{
      const today=localToday();
      const result=await cached(env,ctx,'milestones:'+today,async()=>buildMilestones({...await milestoneInputs(env,today),today}),{ttl:300});
      return Response.json(result,{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({status:'error',message:error.message},{status:500})}
  }

  // Sdílet → Milník: the round numbers reached since joining, with the sessions
  // behind them, and a power record from Intervals.icu (share-milestone.js).
  if(url.pathname==='/app/api/share/milestones'&&request.method==='GET'){
    try{
      const today=localToday();
      const result=await cached(env,ctx,'share-milestones:'+today+':'+units(),async()=>{
        const [inputs,record]=await Promise.all([
          milestoneInputs(env,today),
          intervalsRecord(env,intervalsAuthorization(env.INTERVALS_API_KEY),today).catch(()=>null)
        ]);
        return {...buildShareMilestones({...inputs,today}),record};
      },{ttl:300});
      // Apps from before swim and multisport (no ?swim=1) would name them "days in a row".
      const swim=url.searchParams.get('swim')==='1',weeks=url.searchParams.get('weeks')==='1';
      // Apps from 1.1.2 (?weeks=1) get weeks in a row instead of days in a row; older ones keep the days.
      const items=result.items.filter(i=>(swim||(i.key!=='swim'&&i.key!=='multisport'))&&i.key!==(weeks?'streak':'weeks'));
      return Response.json({...result,items},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({status:'error',message:error.message},{status:500})}
  }

  // Sdílet → Týden: Monday to Sunday of ?date= and the week before (share-week.js).
  if(url.pathname==='/app/api/share/week'&&request.method==='GET'){
    try{
      const today=localToday(),asked=url.searchParams.get('date');
      const date=/^\d{4}-\d{2}-\d{2}$/.test(String(asked||''))&&asked<=today?asked:today;
      const start=shiftDate(mondayOf(date),-7),end=shiftDate(mondayOf(date),6),last=end<today?end:today;
      const result=await cached(env,ctx,'share-week:'+start+':'+today,async()=>{
        const read=path=>app.fetch(new Request('https://internal'+path,{headers:internalAuth}),env,ctx).then(r=>r.ok?r.json():{}).catch(()=>({}));
        const internal=path=>handleDashboardApi(new Request('https://internal'+path),env,ctx,new URL('https://internal'+path)).then(r=>r.ok?r.json():{}).catch(()=>({}));
        // The readiness of each day as Today shows it (readiness.js), its sleep need from the month before.
        const from=shiftDate(start,-30),to=shiftDate(last,1);
        const [rows,gym,health,fitness,sleep,profile]=await Promise.all([
          env.DB.prepare("SELECT source_family,external_id,start_time,end_time,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local','wahoo','google-wearables','apple-health') AND data_type IN ('activity','exercise') AND ((source_family IN ('intervals','local','wahoo') AND data_type='activity') OR (source_family IN ('google-wearables','apple-health') AND data_type='exercise')) AND start_time>=? AND start_time<? AND (record_role IS NULL OR record_role!='duplicate')").bind(env.USER_ID,shiftDate(start,-1),shiftDate(end,2)).all().then(r=>r.results||[]).catch(()=>[]),
          trainingGymPlans(env,start,end).catch(()=>({})),
          googleHealthFor(env,ctx,last).catch(()=>({})),
          cached(env,ctx,'fitness:90',()=>internal('/app/api/fitness?days=90')).catch(()=>({})),
          read('/health/sleep?start='+from+'&end='+to).then(d=>intervalsSleep(env,ctx,d,from,to)).catch(()=>({})),
          dashboardProfile(env).catch(()=>null)
        ]);
        return buildShareWeek({date,today,rows,gymDays:Object.keys(gym).filter(d=>gym[d].logged>0),
          google:health?.wellness||[],intervals:fitness?.wellness||[],sessions:Array.isArray(sleep?.sessions)?sleep.sessions:[],profile});
      },{ttl:300});
      return Response.json(result,{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({status:'error',message:error.message},{status:500})}
  }

  if(url.pathname==='/app/api/coaches'&&request.method==='GET'){
    try{
      // Up to two weeks ahead: the advisers then talk about the planned day.
      const requestedDate=url.searchParams.get('date'),date=validTrainingDay(requestedDate)&&requestedDate<=shiftDate(localToday(),14)?requestedDate:localToday(),ahead=date>localToday(),oldest=shiftDate(date,-14);
      const read=path=>app.fetch(new Request('https://internal'+path,{headers:internalAuth}),env,ctx).then(r=>r.ok?r.json():{}).catch(()=>({}));
      // Form from the same series as Training (/app/api/fitness: Intervals.icu and the watch's workouts), so Today and Training agree.
      const fitnessSeries=cached(env,ctx,'fitness:90',()=>handleDashboardApi(new Request('https://internal/app/api/fitness?days=90'),env,ctx,new URL('https://internal/app/api/fitness?days=90')).then(r=>r.json())).catch(()=>null);
      const fitnessJob=fitnessSeries.then(f=>(Array.isArray(f?.wellness)?f.wellness:[]).filter(r=>String(r.id||'')>=oldest&&String(r.id||'')<=date));
      // A completed ride's intervals (one small Intervals.icu request, cached)
      // let its review compare every step with the plan.
      const dailyJob=read('/analysis/daily?date='+date);
      const rideJob=dailyJob.then(d=>rideDetailsFor(env,ctx,d.training)).catch(()=>({}));
      // The last 7 days against the usual 28 and monotony need 4 weeks of daily
      // loads (workload-ratio.js), from the same cached series as the Training screen.
      const workloadJob=ahead?null:fitnessSeries.then(f=>workloadMetrics(f?.wellness,date)).catch(()=>null);
      const [daily,yesterday,sleepData,rows,profile,athleteState,gym,thresholds,rideDetails,workload]=await Promise.all([
        dailyJob,read('/analysis/daily?date='+shiftDate(date,-1)),
        read('/health/sleep?start='+oldest+'&end='+shiftDate(date,1)).then(d=>intervalsSleep(env,ctx,d,oldest,shiftDate(date,1))),fitnessJob,dashboardProfile(env),
        date>=localToday()?getAthleteState(env.DB):{status:'active',note:'',statusUntil:null},readGymPlan(env.DB,date).catch(()=>null),
        cached(env,ctx,'thresholds',()=>athleteThresholds(env)).catch(()=>null),rideJob,workloadJob
      ]);
      // The gym review compares logged sets with earlier sessions of the same exercises.
      const strengthHistory=(gym?.values||[]).slice(7).some(r=>/^(true|1)$/i.test(String(r?.[8]??'')))?await getStrengthHistory(env.DB,500).catch(()=>[]):[];
      const latest=Array.isArray(rows)&&rows.length?rows.filter(r=>String(r.id||'')<=date).at(-1)||{}:{};
      const fitness={...latest,tsb:latest.ctl!=null&&latest.atl!=null?Number(latest.ctl)-Number(latest.atl):null};
      const council=buildCoachCouncil({strengthHistory,date,daily:withWeekChange(daily,date),yesterday,fitness,sleepSessions:sleepData.sessions||[],athleteState,focus:athleteFocus(profile,date),gym,thresholds,ahead,rideDetails,workload,wellness:Array.isArray(rows)?rows:[]});
      return Response.json({status:'ok',date,...council,athleteState:{status:athleteState.status,note:athleteState.note,statusUntil:athleteState.statusUntil}},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({status:'error',message:error.message},{status:500});}
  }

  if (url.pathname === "/app/api/weight" && request.method === "POST") {
    const body = await request.text();
    return app.fetch(new Request(new URL("/app/api/weight", request.url), {
      method:"POST",
      headers:{...internalAuth,"Content-Type":"application/json"},
      body
    }), env, ctx);
  }

  if (url.pathname === "/app/api/nutrition/log" && request.method === "POST") {
    try {
      const body = await request.json().catch(() => ({}));
      const entries = Array.isArray(body?.entries) ? body.entries : [body];
      if (!entries.length) return Response.json({status:"error",message:"entries is required"},{status:400});
      const results = [];
      for (const entry of entries) {
        let note={};try{note=JSON.parse(entry.note||'{}');}catch{note={text:String(entry.note||'').slice(0,1000)};}
        const foodBody = {
          date: entry.date || null,
          consumed_at: entry.consumed_at || null,
          name: entry.name || "Manual entry",
          kcal: Number(entry.kcal || 0),
          protein_g: Number(entry.protein_g || 0),
          carbs_g: Number(entry.carbs_g || 0),
          fat_g: Number(entry.fat_g || 0),
          // Without a value fibre stays unknown, not 0 g (index.js foodLog).
          fiber_g: entry.fiber_g == null || entry.fiber_g === "" ? null : Number(entry.fiber_g),
          source: entry.source || "dashboard",
          note: JSON.stringify({...note,mealType:String(entry.mealType||note.mealType||'snack').toLowerCase()})
        };
        const foodResponse = await app.fetch(new Request(new URL("/food/log", request.url), {
          method:"POST",
          headers:{...internalAuth,"Content-Type":"application/json"},
          body:JSON.stringify(foodBody)
        }), env, ctx);
        const foodResult = await foodResponse.json().catch(()=>({}));
        if (!foodResponse.ok) throw new Error(foodResult.message || "Food log write failed");
        let googleResult=null;
        if (entry.google !== false) {
          googleResult=await queueFoodGoogleSafely(env,ctx,foodResult.id);
        }
        results.push({food:foodResult,google:googleResult});
      }
      return Response.json({status:"ok",count:results.length,results},{headers:{"Cache-Control":"no-store"}});
    } catch (error) {
      return Response.json({status:"error",message:error.message},{status:500});
    }
  }

  if (url.pathname === "/app/api/fitness" && request.method === "GET") {
    try {
      const days = Math.max(42, Math.min(366, Number(url.searchParams.get("days") || 90)));
      // Up to the user's today (in Sydney or after midnight in Prague, UTC is still yesterday).
      const {from,to} = fitnessDays(days);
      const apiKey = String(env.INTERVALS_API_KEY || "");
      // Without Intervals.icu the load comes from the watch's workouts and the gym (training-load.js);
      // a failed read answers with an error below, which the callers' cache does not keep.
      if (!apiKey) return Response.json({status:"ok",source:"aurin",connected:false,days,wellness:await ownFitness(env,from,to)},{headers:{"Cache-Control":"no-store"}});
      const auth = intervalsAuthorization(apiKey);
      const target = "https://intervals.icu/api/v1/athlete/0/wellness?oldest="+encodeURIComponent(from)+"&newest="+encodeURIComponent(to);
      const response = await intervalsReads(env,ctx)(target,{headers:{Authorization:auth,Accept:"application/json"}});
      const data = await response.json().catch(()=>[]);
      // A revoked or expired key (Connections asks to reconnect it): the load from the
      // watch and the gym as without Intervals.icu, not an error on every Today.
      if (response.status===401||response.status===403) return Response.json({status:"ok",source:"aurin",connected:false,needsReconnect:true,days,wellness:await ownFitness(env,from,to)},{headers:{"Cache-Control":"no-store"}});
      if (!response.ok) return Response.json({status:"error",message:"Intervals wellness HTTP "+response.status,data},{status:response.status});
      const intervalsRows = (Array.isArray(data)?data:[]).map(x=>({...x,tsb:Number.isFinite(Number(x.ctl))&&Number.isFinite(Number(x.atl))?Number(x.ctl)-Number(x.atl):null})).filter(x=>x.id).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
      // Workouts only the watch recorded (not in Intervals.icu) count into CTL too.
      // A failed read leaves them out of this answer only: degraded keeps it out of the cache (api-cache.js).
      const watchExtra = await watchOnlyFitness(env,ctx,from,to).catch(error=>{console.error('Watch-only load',error.message);return false;});
      const wellness = watchExtra ? addLoads(intervalsRows,watchExtra) : intervalsRows;
      return Response.json({status:"ok",source:"intervals.icu",days,wellness,...(watchExtra===false?{degraded:true}:{})},{headers:{"Cache-Control":"no-store"}});
    } catch (error) {
      return Response.json({status:"error",message:error.message},{status:502});
    }
  }


  // Apple Health from the iPhone app (apple-health.js): the phone reads
  // HealthKit and sends sums, nights and workouts; PUT connects (the user's Connect), DELETE disconnects.
  if(url.pathname==='/app/api/health/apple'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    try{
      if(request.method==='GET')return Response.json({status:'ok',...await appleHealthStatus(env.DB,env.USER_ID)},{headers:{'Cache-Control':'no-store'}});
      if(request.method==='POST'){
        if(appleBodyTooLarge(request))return Response.json({message:L('Příliš velký požadavek.', 'The request is too large.')},{status:413});
        const body=await request.json().catch(()=>null);
        if(!body||typeof body!=='object')return Response.json({message:L('Neplatná data.', 'Invalid data.')},{status:400});
        const result=await saveAppleHealth(env.DB,env.USER_ID,body);
        if(result.code)return Response.json({status:result.status,message:result.message},{status:result.code});
        // The phone sends the last days again on every sync. A workout, a night,
        // the morning's first values or an earlier day make the cached screens and
        // the coach's texts outdated at once; today's running totals (steps, energy,
        // zone minutes) reach them within the cache's 10 minutes, as Google's do
        // (apple-health.js meaningfulChange). Food from other apps only what shows food,
        // and the Food sentence is written again at once, as after the user's own meal.
        if(result.meaningful){await bumpCacheVersion(env.DB);await markScreenTextsStale(env).catch(()=>{});}
        else if(result.foodChanged){await bumpCacheVersion(env.DB,{food:true});await markScreenTextsStale(env).catch(()=>{});}
        // Today's steps and heart rate on Today and the widgets: the day's sums now, not in 2 minutes.
        if(result.changed&&!result.meaningful)await forgetCached(env,'google-dashboard:'+localToday());
        // Apple Watch workouts pair with Intervals.icu activities like Google's do.
        const from=Date.parse(body.windows?.exercise?.from||'');
        if(result.workouts&&Number.isFinite(from))ctx.waitUntil(matchActivities(env,{days:Math.min(400,Math.ceil((Date.now()-from)/86400000)+1)}).catch(error=>console.error('Activity matching failed',error.message)));
        // New resting and maximum heart rate reach the profile's automatic values now, not the next day.
        if(result.meaningful)ctx.waitUntil(refreshSuggestions(env,{force:true}).catch(error=>console.error('Profile suggestions not refreshed',error.message)));
        // Last night arrived: the morning readiness push, once a day (push.js).
        if(result.saved&&hasLastNight(body.records))ctx.waitUntil(morningPush(env,ctx,{fresh:true}).catch(error=>console.error('Morning push failed',error.message)));
        // Only running totals: the screen kept for the coach's text stays (fetch below).
        return Response.json(result,{headers:{'Cache-Control':'no-store',...(result.meaningful||result.foodChanged?{}:{[UNCHANGED_HEADER]:'1'})}});
      }
      if(request.method==='PUT'){const result=await connectAppleHealth(env.DB,env.USER_ID);await bumpCacheVersion(env.DB);return Response.json(result,{headers:{'Cache-Control':'no-store'}});}
      if(request.method==='DELETE'){const result=await disconnectAppleHealth(env.DB,env.USER_ID);await bumpCacheVersion(env.DB);return Response.json(result,{headers:{'Cache-Control':'no-store'}});}
      return Response.json({message:'Method not allowed'},{status:405});
    }catch(error){console.error('Apple Health',error);return Response.json({message:error.message},{status:500});}
  }

  if(url.pathname==='/app/api/sync'&&['POST','GET'].includes(request.method)){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.method==='GET')return Response.json(await dashboardSyncStatus(env.DB),{headers:{'Cache-Control':'no-store'}});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    if(missingProviders(env).length===2&&!(env.CONNECTED_PROVIDERS||[]).some(p=>p==='ultrahuman'||p==='whoop'||p==='wahoo'))return Response.json({status:'idle',message:L('Žádná služba není propojená.', 'No service is connected.')});
    await initialImport(env,ctx);
    const run=await startDashboardSync(env.DB,ctx,()=>recentDashboardImport(env,ctx));
    return Response.json({...run,status:'accepted'},{status:202,headers:{'Cache-Control':'no-store'}});
  }

  {const r=await handleGymPlanApi(request,env,ctx,url,session,internalAuth);if(r!==undefined)return r;}
  if (url.pathname === "/app/api/gym/generate" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    if (body && typeof body === "object") delete body.diagnostic;
    // Training time is set only in the week plan: the day's gym chip sets the
    // length (and upper/full body unless the request chose the focus), and the
    // day's available time caps it.
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.date||"")) ? body.date : localToday();
    try {
      assertTrainingAllowed(await getAthleteState(env.DB));
      const prefs=await getWeekPlan(env.DB,day);
      // "Workout: upper body" from Svaly: the athlete's usual length, but no
      // longer than the free time saved for the day (a guessed 'auto' week
      // does not cap it, and under 30 minutes the tap itself is the choice).
      if (body?.autoLength === true) {
        const usual = Math.round(Number(body.usualMinutes)) || 60;
        const free = prefs?.availabilityMode === 'auto' ? null : Number(availabilityOn(prefs, day).minutes);
        body.durationMinutes = Math.max(30, Math.min(120, free >= 30 ? Math.min(usual, free) : usual));
      }
      delete body.autoLength; delete body.usualMinutes;
      if (body?.durationMinutes == null) {
        const chip = targetFor(await computeWeekTargets(env, ctx, mondayOfDate(day), prefs).catch(() => null), day, "gym");
        if (chip) { body.durationMinutes = chip.minutes; if (chip.role === "gym_upper" && !body?.focus && !body?.focusMuscles && !body?.forceProtectLegs) { body.focus = "upper"; body.focusSource = "week"; } }
      }
      const budget=trainingBudget(prefs,day,body.durationMinutes==null?null:Number(body.durationMinutes),{userInitiated:body.userInitiated===true});
      if(budget!=null&&budget<30)throw new Error(L('Na gym potřebuješ alespoň 30 minut dostupného času.', 'The gym needs at least 30 minutes of available time.'));
      if(budget!=null)body.durationMinutes=budget;
    }catch(error){return Response.json({message:error.message},{status:400})}
    const internal = new URL("/strength/generate-plan", request.url);
    const response = await app.fetch(new Request(internal,{
      method:"POST",
      headers:{...internalAuth,"Content-Type":"application/json"},
      body:JSON.stringify({...body,date:body?.date||null})
    }),env,ctx);
    const data=await response.json().catch(()=>({status:"error",message:"Invalid response"}));
    if(body.preview===true&&data.plan&&response.ok){
      await ensureCoachInboxTable(env.DB);
      const draft={kind:'gym_preview',plan:data.plan,minutes:body.durationMinutes||60,startTime:body.startTime||null};
      const saved=await env.DB.prepare('INSERT INTO coach_inbox(user_id,channel,message,draft_json) VALUES(?,?,?,?)').bind(env.USER_ID,'gym',L('Návrh z týdenního plánu', 'Proposal from the week plan'),JSON.stringify(draft)).run();
      data.draftId=saved.meta?.last_row_id;
      data.minutes=draft.minutes;
      data.muscles=Object.fromEntries([...new Set(data.plan.rows.map(r=>r?.[1]).filter(Boolean))].map(name=>[name,exerciseMuscles(name)]));
    }
    return Response.json(data,{status:response.status,headers:{"Cache-Control":"no-store"}});
  }

  if (request.method !== "GET") return Response.json({ status: "error", message: "Method not allowed" }, { status: 405 });

  if (url.pathname === "/app/api/week") {
    const requestedStart = url.searchParams.get("start");
    const start = requestedStart && /^\d{4}-\d{2}-\d{2}$/.test(requestedStart)
      ? requestedStart
      : userWeekStart();
    const dates = Array.from({length:7}, (_, i) => shiftDate(start, i));
    // lite=1, for the coach's inputs: each day's analysis only, which already
    // has the day's food totals and targets (daily.nutrition); the full food
    // log is for the Food screens, and the coach does not read it (loadCoachInputs).
    const lite = url.searchParams.get("lite") === "1";
    // Seven days of analysis and food are the slowest read of
    // the app; it is cached for two minutes and dropped by any change the user
    // makes (the cache version), so a new ride still shows up soon.
    const week = await cached(env, ctx, (lite ? 'week-api-lite:' : 'week-api:') + start, async () => {
    await ensureGymPlans(env.DB);
    // The week's gym cancellations, its saved gym plans (generated, confirmed or
    // built by hand, so a day shows its plan even before or without an
    // Intervals.icu event) and the profile: side by side, one database trip.
    const [cancelledRows,gymRows,profile]=await Promise.all([env.DB.prepare('SELECT workout_date FROM gym_plan_cancellations WHERE user_id=? AND workout_date>=? AND workout_date<=?').bind(env.USER_ID,start,dates[6]).all(),
      env.DB.prepare('SELECT workout_date,values_json FROM gym_plans WHERE user_id=? AND workout_date>=? AND workout_date<=?').bind(env.USER_ID,start,dates[6]).all().catch(()=>({results:[]})),dashboardProfile(env)]);
    const cancelledGym=new Set(cancelledRows.results.map(r=>r.workout_date));
    const gymPlans=new Map((gymRows.results||[]).map(r=>{let v=[];try{v=JSON.parse(r.values_json);}catch{}const rows=(Array.isArray(v)?v.slice(7):[]).filter(x=>x?.[1]);return [r.workout_date,rows.length?{name:String(v[2]?.[3]||'').slice(0,120),exercises:new Set(rows.map(x=>x[1])).size,sets:rows.filter(x=>String(x[0]||'WORK').toUpperCase()==='WORK').length}:null];}).filter(([,p])=>p));
    // Same calorie target as the day view: one Google Health read covers the week (dashboard-shared.js weekHealthDate).
    const healthDate = weekHealthDate(start, localToday());
    const health = profile && healthDate ? await googleHealthFor(env, ctx, healthDate).catch(error => { console.error("Energy budget unavailable", error.message); return null; }) : null;
    // D1 runs one query at a time: three days at once keep its queue short
    // (all seven at once overloaded it when several weeks were asked together).
    // Each day's analysis takes its rows from one read of the whole week
    // (day-reads.js): about 5 queries instead of 35. Only for this week's days.
    const together = readDaysTogether(env.DB, env.USER_ID, start, shiftDate(start, 7), dayStartUtc);
    const days = await mapLimit(dates, 3, async date => {
      const dailyUrl = new URL("/analysis/daily", request.url);
      dailyUrl.searchParams.set("date", date);
      const foodUrl = new URL("/food/log", request.url);
      foodUrl.searchParams.set("date", date);
      const read = () => Promise.all([
        app.fetch(new Request(dailyUrl, {method:"GET",headers:internalAuth}), env, ctx),
        ...(lite ? [] : [app.fetch(new Request(foodUrl, {method:"GET",headers:internalAuth}), env, ctx)])
      ].map(async response => { const r = await response; return { ok: r.ok, body: await r.json() }; }));
      // A closed day (two or more days back) is read once and kept for hours
      // under the cache version (api-cache.js closedDay): the coach's three
      // weeks and the Week screen no longer analyse the past days every 10
      // minutes. A failed read is not kept.
      const reads = closedDay(date, localToday())
        ? cached(env, ctx, (lite ? 'closed-daily:' : 'closed-day:') + date, () => read().then(parts => parts.every(p => p.ok) ? parts : { status: 'error', parts }), { ttl: CLOSED_DAY_TTL_SECONDS }).then(v => Array.isArray(v) ? v : v.parts)
        : read();
      const dayOf = daily => ({
        date,
        gymCancelled:cancelledGym.has(date),
        gymPlan:cancelledGym.has(date)?null:gymPlans.get(date)||null,
        daily: applyEnergyBudget(daily, profile, {today: health?.wellness?.find(w => w.id === date) || {}})
      });
      if (lite) return dayOf((await reads)[0].body);
      const [{ body: daily }, { body: food }] = await reads;
      return { ...dayOf(daily), food };
    }).finally(together);
    return {status:"ok",start,end:dates[6],days};
    }, { ttl: 120 });
    return Response.json(week,{headers:{"Cache-Control":"no-store"}});
  }

  const routes = {
    "/app/api/daily": "/analysis/daily",
    "/app/api/weight": "/health/weight",
    "/app/api/activities": "/health/activities",
    "/app/api/nutrition": "/health/nutrition",
    "/app/api/sleep": "/health/sleep"
  };
  const target = routes[url.pathname];
  if (!target) return Response.json({ status: "error", message: "Not found" }, { status: 404 });
  // Sleep: Google Health nights, and the nights only Intervals.icu has (Apple Health, Garmin…).
  if (url.pathname === "/app/api/sleep") {
    const internal = new URL(target, request.url);for (const [key, value] of url.searchParams) internal.searchParams.set(key, value);
    const response = await app.fetch(new Request(internal, { method: "GET", headers: internalAuth }), env, ctx);
    if (!response.ok) return response;
    const start = url.searchParams.get("start") || shiftDate(localToday(), -30), end = url.searchParams.get("end") || shiftDate(localToday(), 1);
    return Response.json(await intervalsSleep(env,ctx,await response.json(),start, end), { headers: { "Cache-Control": "no-store" } });
  }

  const internal = new URL(target, request.url);
  for (const [key, value] of url.searchParams) internal.searchParams.set(key, value);
  const response = await app.fetch(new Request(internal, { method: "GET", headers: internalAuth }), env, ctx);
  if(url.pathname==='/app/api/daily'&&response.ok){const daily=await response.json(),date=url.searchParams.get('date')||localToday();try{const profile=await dashboardProfile(env);if(profile)applyEnergyBudget(daily,profile,await googleHealthFor(env,ctx,date));}catch(e){console.error('Energy budget unavailable',e.message);}return Response.json(withWeekChange(daily,date),{headers:{'Cache-Control':'no-store'}});}
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  return new Response(response.body, { status: response.status, headers });
}

// The concrete workout of a proposed 'workout' action (library workout or
// gym plan, not yet in the calendar); a gym plan carries the muscles of its exercises.
// The ride/run coach as "Navrhnout trénink na dnes" builds it when the athlete
// chose nothing: the plan's session or the week's role for the day, the day's
// free time and what the athlete can do. Doporučení trenéra uses it, so its
// option is the workout the library then proposes.
async function defaultDayCoach(env,inputs,date,sport,{prefs,plan,targets}){
  const chip=prefs?targetFor(targets,date,sport):null,planned=chip?.plan||null;
  const focus=(planned?({quality:systemOf(sport,planned.family),test:'threshold',long:'long_endurance',easy:'endurance',recovery:'recovery'})[planned.kind]:null)||roleFor(prefs,date,sport,plan?.roles)?.focus||null;
  return buildCyclingCoachV2({...inputs,availabilityMinutes:trainingBudget(prefs,date,chip?.minutes||null),ownLength:ownLength(prefs,date,sport),...await capabilitiesWithLevel(env.DB,sport).then(c=>({capabilities:c.capabilities,experience:c.level})),sport,goal:focus?{focus,...(planned?{plan:true}:{})}:null});
}
// A planned event's workout as the watch and the files get it: its library
// workout in its place (indoor or outdoor), else the event itself, with the
// athlete's steps and minutes. Null: no such event.
async function plannedWorkoutOf(env,ctx,id){
  const row=await env.DB.prepare("SELECT payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local') AND data_type='planned-workout' AND external_id=?").bind(env.USER_ID,'planned:'+id).first();
  let event=null;try{event=JSON.parse(row?.payload_json||'null');}catch{event=null;}
  const link=await env.DB.prepare('SELECT workout_id,environment FROM workout_schedule_links WHERE user_id=? AND intervals_event_id=? ORDER BY id DESC LIMIT 1').bind(env.USER_ID,id).first().catch(()=>null);
  const library=link?await getWorkout(env.DB,link.workout_id).catch(()=>null):null;
  if(!event&&!library)return null;
  const thresholds=await cached(env,ctx,'thresholds',()=>athleteThresholds(env)),w=library?renderForEnvironment(library,link.environment==='indoor'?'indoor':'outdoor',{poolLength:thresholds?.poolLength}):plannedEventWorkout(event),kind=w.sport==='run'||w.sport==='swim'?w.sport:'ride';
  let structure=[];try{structure=JSON.parse(w.structure_json||'[]')}catch{}
  w.steps=athleteSteps(structure,kind,w.environment,thresholds);w.duration_minutes=athleteMinutes(w,structure,kind,thresholds);
  return {workout:w,library,thresholds,kind,event};
}
// Today's planned ride, run or swim as the day coach has it (load ramp-back
// review 2026-11-25, C1). On a day the coach eases the plan (red readiness,
// signs of illness, a pain, a break, the first days after Nemoc, 48 h after a
// hard day…) the watch's "Open in Workout", the plan's detail and the .fit and
// .zwo files get the coach's version, so none of them offers the intervals
// the phone says to skip. Null: the plan stands (another day, the coach keeps
// it, or the coach's version could not be made). planned: the plan's workout.
async function coachTodayVersion(env,ctx,eventId,planned){
  const id=String(eventId||'').replace(/^planned:/,''),date=localToday();
  if(!id||!planned)return null;
  // "Vrátit původní" today: the plan stands everywhere, the watch too.
  const eased=(await getAthleteState(env.DB).catch(()=>null))?.eased;
  if(eased?.day===date&&eased.status==='restored'&&(eased.items||[]).some(x=>x.from===id))return null;
  const event=await env.DB.prepare("SELECT start_time,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local') AND data_type='planned-workout' AND external_id=?").bind(env.USER_ID,'planned:'+id).first().catch(()=>null);
  if(String(event?.start_time||'').slice(0,10)!==date)return null;
  // Only a ride, run or swim by the event's own type (a gym or yoga event reads as a ride in plannedEventWorkout).
  let payload={};try{payload=JSON.parse(event.payload_json||'{}');}catch{}
  const sport=eventSport(payload);
  if(!['ride','run','swim'].includes(sport))return null;
  const u=new URL('https://internal/app/api/workouts/generate');
  // At most 4 s: a slow coach never holds the watch or the file, the plan goes out instead.
  const call=handleDashboardApi(new Request(u,{method:'POST',headers:{Origin:u.origin,'Content-Type':'application/json'},body:JSON.stringify({date,sport,environment:planned.environment==='indoor'?'indoor':planned.environment==='outdoor'?'outdoor':'auto'})}),env,ctx,u,{signedIn:true}).catch(()=>null);
  const response=await Promise.race([call,new Promise(resolve=>setTimeout(()=>resolve(null),4000))]);
  const g=response?.ok?await response.json().catch(()=>null):null;
  if(g?.status!=='ok'||!g.workout)return null;
  return coachEases(planned,g)?{workout:g.workout,from:{name:planned.name||null,kind:kindOfSystem(planned.primary_system||planned.name,'endurance'),minutes:Number(planned.duration_minutes)||null},why:(g.adaptations||[]).filter(Boolean).join(', ')||null}:null;
}

// The athlete's ratings since a day: library workouts (workout_feedback) and
// the "Jak to šlo?" of any other session (coach_reflections).
async function feedbackSince(env,since){
  const library=await recentWorkoutFeedback(env.DB,since).catch(()=>[]);
  const own=(await listReflections(env.DB,{limit:20}).catch(()=>[])).filter(r=>r.date>=since&&(r.rpe!=null||r.notes)&&!library.some(f=>r.workoutId&&f.workoutId===r.workoutId));
  return [...library,...own.map(r=>({date:r.date,workoutId:r.workoutId||null,name:null,system:null,sport:null,rpe:r.rpe,notes:r.notes||null,completedPercent:null}))].sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,14);
}
// The ready ride, run and gym of the day's options (Aktivita dne): the coach's
// workout as the library's Návrh kouče makes it (the AI picks or writes only
// the best one's) and the gym proposal; the rest have fixed lines.
async function pickDetails(env,ctx,ranked,date,gymPlan,{ai=true,aiBudgetMs=null}={}){
  const thresholds=await cached(env,ctx,'thresholds',()=>athleteThresholds(env)).catch(()=>({}));
  const post=async(path,body)=>{const u=new URL('https://internal'+path),r=await handleDashboardApi(new Request(u,{method:'POST',headers:{Origin:u.origin,'Content-Type':'application/json'},body:JSON.stringify(body)}),env,ctx,u,{signedIn:true});const d=await r.json().catch(()=>null);return r.ok?d:null;};
  const out={};
  await Promise.all(ranked.options.map(async o=>{
    try{
      if(o.kind==='ride'||o.kind==='run'||o.kind==='swim'&&o.action==='library'){
        // A day the decision keeps below hard (day-decision.js) gets an endurance workout, as the option's title says.
        const g=await post('/app/api/workouts/generate',{date,sport:o.kind,environment:'auto',ai:ai&&o.best===true&&o.kind!=='swim',...(ranked.cap&&ranked.cap!=='hard'?{focus:'endurance'}:{}),...(aiBudgetMs?{aiBudgetMs}:{})}),w=g?.status==='ok'?g.workout:null;
        if(!w)return;
        let structure=[];try{structure=JSON.parse(w.structure_json||'[]')}catch{}
        const steps=athleteSteps(structure,o.kind,w.environment,thresholds);w.duration_minutes=athleteMinutes(w,structure,o.kind,thresholds);
        const {structure_json,...workout}=w;
        out[o.kind]={workout:{...workout,steps,ai:w.ai||g.ai||null},lines:workoutLines(steps,o.kind),minutes:Math.round(Number(w.duration_minutes)||0)||null};
      }else if(o.kind==='gym'){
        if((gymPlan?.values||[]).length>7){out.gym={lines:gymLines(gymPlan.values),gym:{planned:true}};return;}
        const g=await post('/app/api/gym/generate',{date,durationMinutes:60,preview:true,...(ranked.lowerTired?{focus:'upper'}:{})});
        if(g?.plan?.rows&&g.draftId)out.gym={lines:gymLines(g.plan.rows),gym:{draftId:g.draftId,rows:g.plan.rows}};
      }
    }catch(error){console.error('Activity of the day',o.kind,error?.message||error);}
  }));
  return out;
}
// One quick change of a coach's workout card: the action changed, its preview
// built again, the draft saved. The same change a third time in a month is
// remembered (coach-quick-change.js).
// Chat v1: "Vrátit" (the card's button, or the words in the chat) under a
// confirmed change of the day's gym plan; its chat finds it again.
// "Vrať to" of the chat: each change of the last answer back, one by one; what
// went back is said even when another part could not (activity-chat-edits.js).
// A food back from a coach card goes to Google Health again (routes-food.js).
async function foodUndoGoogle(env,ctx,r){if(r?.foodId!=null&&ctx)await queueFoodGoogleSafely(env,ctx,r.foodId);}
// The undone workout is a proposal again, so its card can be confirmed once more (coach-reopen.js).
async function reopenUndone(env,r){
  if(!r?.draftId||!['gym_plan','planned'].includes(r.kind))return false;
  return reopenDraft(env.DB,r.draftId,'confirmed',localToday()).catch(error=>{console.error('Proposal not reopened',error.message);return false;});
}
async function undoTokens(env,last,ctx=null){
  const done=[],failed=[];
  const keys=[],settings=[];
  for(const token of last.tokens||[last.token])await undoActivityChange(env,token).then(async r=>{done.push(r?.proposal||last.proposal);if(r?.activityKey)keys.push(r.activityKey);await reopenUndone(env,r);
    // A phone setting (units, language, a notification) the app puts back itself, as after the card's Vrátit (audit K10).
    if(r?.kind==='app_setting'||r?.kind==='notify_off')settings.push({type:r.kind,draftId:r.draftId??null,...(r.setting?{setting:r.setting}:{}),...(r.notifyKind?{notifyKind:r.notifyKind}:{})});
    await foodUndoGoogle(env,ctx,r);},error=>failed.push(error.message));
  if(!done.length)return {proposal:last.proposal,done:false,reason:failed[0]};
  await bumpCacheVersion(env.DB).catch(()=>null);
  return {proposal:done.join(', '),done:true,...(keys.length?{activityKeys:keys}:{}),...(settings.length?{settings}:{}),...(failed.length?{reason:L('Část změny vrátit nešlo: ','Part of the change could not be undone: ')+failed[0]}:{})};
}
// The card's chat for the undo of a done activity (kcal, hide, merge, time).
const activityUndoMeta=(draft,draftId)=>({chatId:Number(draft.chatId)||null,messageId:Number(draft.messageId)||null,draftId:Number(draftId)||null,proposal:actionSummary(draft.action)});
// The same for a planned ride, run or swim of the app (activity-chat-edits.js planned).
async function plannedUndo(env,draft,change,draftId){
  if(!chatV1On(env)||!change.start&&!change.from)return {};
  return rememberChange(env,{kind:'planned',...change,chatId:Number(draft.chatId)||null,messageId:Number(draft.messageId)||null,draftId:Number(draftId)||null,proposal:actionSummary(draft.action)}).then(undo=>({undo}),error=>{console.error('Planned undo not kept',error.message);return {};});
}
async function gymUndo(env,draft,before,after,draftId,extra={}){
  if(!chatV1On(env))return {};
  // A token that could not be kept leaves the change made, without Vrátit.
  return rememberChange(env,{kind:'gym_plan',date:draft.action.date,before,after,...extra,chatId:Number(draft.chatId)||null,draftId:Number(draftId)||null,proposal:actionSummary(draft.action)}).then(undo=>({undo}),error=>{console.error('Gym undo not kept',error.message);return {};});
}
async function adjustCoachDraft(env,ctx,row,draft,body){
  const a=draft.action,chip=String(body.chip||'');
  if(a?.type!=='workout'||!QUICK_CHIPS.includes(chip))throw new Error(L('Tenhle návrh se upravit nedá.', 'This proposal can\'t be changed.'));
  if(!validTrainingDay(a.date)||a.date<localToday())throw new Error(L('Návrh je určený pro minulý den. Požádej o nový návrh.', 'The proposal is for a past day. Ask for a new proposal.'));
  let next,change=null;
  if(chip==='undo'){if(!draft.original)throw new Error(L('Není co vrátit.', 'There is nothing to undo.'));next=draft.original;}
  else{
    ({action:next,change}=quickChange(a,chip,draft.quick,{date:String(body.date||'')}));
    if(next.sport==='gym'&&!next.trim&&['easier','harder'].includes(chip))next.preview=await scaledGymPreview(env,a.preview,next.loadStep-(a.loadStep||0));
    else{
      next.preview=await workoutPreview(env,ctx,next);
      next.preview.strain=proposalStrain(next,next.preview.workout);
      if(next.sport==='gym'&&!next.trim&&next.loadStep)next.preview=await scaledGymPreview(env,next.preview,next.loadStep);
      if(!previewFollows(chip,a,next))throw new Error(chip==='harder'?L('Těžší trénink pro tenhle den generátor nepřipravil.', 'The generator didn\'t prepare a harder session for this day.'):L('Lehčí trénink se nepodařilo připravit.', 'Could not prepare an easier session.'));
    }
    next.quickChange=change;
  }
  const history=chip==='undo'?(draft.quickChanges||[]):[...(draft.quickChanges||[]),quickEntry(chip,next.date,row.id)];
  const saved={...draft,action:next,original:chip==='undo'?null:draft.original||a,quickChanges:history};
  const updated=await env.DB.prepare("UPDATE coach_inbox SET draft_json=? WHERE user_id=? AND id=? AND status='draft'").bind(JSON.stringify(saved),env.USER_ID,row.id).run();
  if(updated.meta?.changes!==1)throw new Error(L('Návrh už byl vyřízen.', 'The proposal has already been handled.'));
  // Earlier changes of this month's cards, for "the same choice a third time".
  let memory=null;
  // A ghost chat's card (assistant-chats.js) teaches the coach nothing, and is not counted.
  if(chip!=='undo'&&chip!=='day'&&!draft.ghost){
    const rows=await env.DB.prepare("SELECT id,draft_json FROM coach_inbox WHERE user_id=? AND id<>? AND created_at>=datetime('now','-30 days') AND draft_json LIKE '%\"quickChanges\"%'").bind(env.USER_ID,row.id).all().catch(()=>({results:[]}));
    const earlier=(rows.results||[]).flatMap(r=>{try{const d=JSON.parse(r.draft_json);return d.ghost?[]:d.quickChanges||[];}catch{return [];}});
    const state=await getAthleteState(env.DB).catch(()=>({memories:[]}));
    memory=state.memoryOff?null:quickMemory(chip,next.date,[...earlier,...history],state.memories||[]);
    if(memory)await updateAthleteState(env.DB,{memory}).catch(error=>{console.error('Quick change memory failed',error.message);memory=null;});
  }
  const options=quickOptions(next,draft.quick);
  return {status:'ok',action:{...next,draftId:row.id,...(options?{quick:options}:{})},...(memory?{memoryChanges:{saved:memory,forgotten:[],updated:[]}}:{})};
}
// A gym preview with its loads a step lighter or heavier, saved as a new gym
// draft so "Zpět" still confirms the one before.
async function scaledGymPreview(env,preview,step){
  if(!preview?.draftId||!preview.plan?.rows)throw new Error(L('Gym plán se nepodařilo připravit. Požádej o nový návrh.', 'The gym plan couldn\'t be prepared. Ask for a new proposal.'));
  const row=await env.DB.prepare('SELECT draft_json FROM coach_inbox WHERE user_id=? AND id=?').bind(env.USER_ID,Number(preview.draftId)).first();
  const gym=row?parseRenamed(row.draft_json):null;
  if(gym?.kind!=='gym_preview'||!gym.plan?.rows)throw new Error(L('Gym plán se nepodařilo připravit. Požádej o nový návrh.', 'The gym plan couldn\'t be prepared. Ask for a new proposal.'));
  const rows=scaleGymRows(gym.plan.rows,step);
  if(JSON.stringify(rows)===JSON.stringify(gym.plan.rows))throw new Error(L('Váhy už upravit nejde.', 'The weights can\'t be changed.'));
  const ins=await env.DB.prepare('INSERT INTO coach_inbox(user_id,channel,message,draft_json) VALUES(?,?,?,?)').bind(env.USER_ID,'gym',L('Úprava návrhu kouče','Coach proposal changed'),JSON.stringify({...gym,plan:{...gym.plan,rows}})).run();
  return {...preview,draftId:ins.meta?.last_row_id,plan:{...preview.plan,rows:scaleGymRows(preview.plan.rows,step)}};
}
async function workoutPreview(env,ctx,a){
  // The day's own plan shortened (coach-actions.js): its rows as they will be saved.
  if(a.sport==='gym'&&a.trim){
    const rows=a.trim.values.slice(a.trim.values.findIndex(r=>r?.[0]==='Typ'&&r?.[1]==='Cvik')+1).filter(r=>r?.[1]);
    return {status:'ok',plan:{planName:a.workoutName,rationale:[a.trim.removed.length?L('Vynechávám: ','Leaving out: ')+a.trim.removed.join(', '):a.trim.added?.length?L('Přidávám: ','Adding: ')+a.trim.added.join(', '):null,a.trim.raised?.length?L('Víc sérií: ','More sets: ')+a.trim.raised.join(', ')+L('. Nech si 2 až 3 opakování v rezervě','. Keep 2 to 3 reps in reserve'):null,a.loadStep?(a.loadStep<0?L('Váhy lehčí o ','Weights lighter by '):L('Váhy těžší o ','Weights heavier by '))+Math.abs(a.loadStep)+L(Math.abs(a.loadStep)===1?' krok':' kroky',Math.abs(a.loadStep)===1?' step':' steps'):null].filter(Boolean).join('. ')||null,rows},muscles:Object.fromEntries([...new Set(rows.map(r=>r[1]))].map(name=>[name,exerciseMuscles(name)]))};
  }
  const path=a.sport==='gym'?'/app/api/gym/generate':'/app/api/workouts/generate';
  // The library workout named in the answer, at the proposed length; without one
  // the kind the answer recommends, and only without that the coach picks.
  // Open water: the open-water swim of the length that fits, rendered by time outside.
  const lake=a.sport==='swim'&&a.openWater&&!a.workoutId?planWorkoutId('swim',{family:'swim-open-water'},a.minutes):null,lakeWorkout=lake?await getWorkout(env.DB,lake).catch(()=>null):null;
  const exact=lakeWorkout?{workoutId:lakeWorkout.id,resizeTo:lakeWorkout.duration_minutes}:a.workoutId&&a.sport!=='gym'?{workoutId:a.workoutId,resizeTo:a.minutes}:a.sport!=='gym'&&FOCUS_OF[a.kind]?{focus:FOCUS_OF[a.kind]}:a.sport==='gym'&&Array.isArray(a.gymMuscles)&&a.gymMuscles.length?{focusMuscles:a.gymMuscles}:a.sport==='gym'&&a.gymFocus?{focus:a.gymFocus}:{};
  const internalUrl=new URL('https://internal'+path),response=await handleDashboardApi(new Request(internalUrl,{method:'POST',headers:{Origin:internalUrl.origin,'Content-Type':'application/json'},body:JSON.stringify({date:a.date,sport:a.sport,durationMinutes:a.minutes,availabilityMinutes:a.minutes,environment:a.sport==='swim'&&a.openWater?'outdoor':'auto',preview:true,userInitiated:true,fromCoach:true,...(a.insisted?{insisted:true}:{}),...(a.sport==='gym'&&a.gymAvoid?.length?{excludeExercises:a.gymAvoid}:{}),...(a.block||{}),...exact})}),env,ctx,internalUrl,{signedIn:true});
  const result=await response.json();if(!response.ok||result.status!=='ok')throw new Error(result.message||L('Trénink se nepodařilo připravit.', 'The workout couldn\'t be prepared.'));
  if(a.sport==='gym'&&result.plan?.rows)result.muscles=Object.fromEntries([...new Set(result.plan.rows.map(r=>r?.[1]).filter(Boolean))].map(name=>[name,exerciseMuscles(name)]));
  return result;
}
// Workout library: search, generate, schedule, feedback, capabilities.
async function handleWorkoutsApi(request,env,ctx,url,session,internalAuth){
  if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
  const sport=['run','swim'].includes(url.searchParams.get('sport'))?url.searchParams.get('sport'):'ride';
  const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''));
  try{
    if(url.pathname==='/app/api/workouts/capabilities'&&request.method==='GET')return Response.json({status:'ok',sport,capabilities:await getCapabilities(env.DB,sport)},{headers:{'Cache-Control':'no-store'}});
    // Training › Levels: the three sports in one answer (workout-library.js trainingLevels).
    if(url.pathname==='/app/api/workouts/levels'&&request.method==='GET')return Response.json({status:'ok',sports:await trainingLevels(env.DB,localToday())},{headers:{'Cache-Control':'no-store'}});
    if(url.pathname==='/app/api/workouts/scheduled'&&request.method==='GET')return Response.json({status:'ok',workouts:await getScheduledWorkouts(env.DB)},{headers:{'Cache-Control':'no-store'}});
    // One library workout as ridden outdoors or indoors (steps, watts, notes).
    // A planned event of the week drawn like a library workout: the library
    // workout it was scheduled from, or the structure of the Intervals.icu event.
    if(url.pathname==='/app/api/workouts/planned'&&request.method==='GET'){
      const id=String(url.searchParams.get('id')||'').replace(/^planned:/,'');
      if(!id)return Response.json({status:'error',message:L('Chybí trénink.', 'The workout is missing.')},{status:400});
      const planned=await plannedWorkoutOf(env,ctx,id);
      if(!planned)return Response.json({status:'error',message:L('Trénink nebyl nalezen.', 'The workout wasn\'t found.')},{status:404});
      const {library,thresholds,kind}=planned;let w=planned.workout;
      const day=url.searchParams.get('date'),time=url.searchParams.get('time');
      // Today (the watch and the detail send ?date=): the day coach's version when it eases the plan (C1).
      const coachDay=day===localToday()?await coachTodayVersion(env,ctx,id,{...w,sport:kind}).catch(()=>null):null;
      if(coachDay)w={...coachDay.workout,name:coachDay.workout.name};
      // Horko (heat-advice.js) for today's ride or run outdoors, over its time (?date=&time= from the app) and length.
      const heat=day===localToday()&&w.environment!=='indoor'?heatAdvice({sport:w.sport,weather:(await todayPlace(env,ctx,day)).forecast,time:/^\d{1,2}:\d{2}/.test(time||'')?time:null,minutes:w.duration_minutes,intervals:isHardSession(w,kind)})?.text||null:null;
      // Carbs per hour for the card and the detail (Carbs B): the same table as the
      // calendars and the coach, capped by the athlete's level in the sport.
      const fuel=kind==='swim'||(!library&&!['ride','run'].includes(eventSport(planned.event)))?null:fuelPlan(w.duration_minutes,w.primary_system||systemOfIntensity(w.intensity_factor,kind),kind,await capabilitiesWithLevel(env.DB,kind).then(c=>c.level,()=>null));
      return Response.json({status:'ok',source:coachDay?'coach':library?'library':'intervals',workout:w,...(coachDay?{coachToday:{from:coachDay.from,why:coachDay.why}}:{}),...(heat?{heat}:{}),...(fuel?{fuel}:{}),athlete:{ftp:thresholds.ftp,indoorFtp:rideFtpFor(thresholds,'indoor').ftp,indoorFtpEstimated:rideFtpFor(thresholds,'indoor').estimated,runThresholdPace:thresholds.runThresholdPace}},{headers:{'Cache-Control':'no-store'}});
    }
    // The library's day: the coach of the week plan's role and the day's time
    // and the search's filters, as the list and the AI's own workout use them.
    const libraryDay=async params=>{
      const date=validDate(params.get('date'))?params.get('date'):localToday();
      // The same coach as the library's Návrh kouče (the week plan's role and
      // the day's time), so the list ranks what the proposal above it says.
      const prefs=await getWeekPlan(env.DB,date).catch(()=>null),plan=prefs?await planForWeek(env,ctx,mondayOfDate(date)).catch(()=>null):null;
      const week={prefs,plan,targets:prefs?await computeWeekTargets(env,ctx,mondayOfDate(date),prefs).catch(()=>null):null};
      const coach=await defaultDayCoach(env,{...await loadCoachInputs(env,ctx,internalAuth,date),athleteState:await getAthleteState(env.DB).catch(()=>null)},date,sport,week);
      const context={readiness:coach.readiness.status,hardBikeDaysRolling7d:coach.load.hardBikeDaysRolling7d,phase:String(params.get('phase')||'')};
      // Without a length the list is ranked by the length of the coach's
      // session (the free time is only its limit), indoors shorter, as the
      // proposal is; no length is filtered out.
      const filters=parseWorkoutSearchFilters(params),free=Number(coach.constraints?.availableMinutes)||null,coachMinutes=Number(coach.recommendation?.session?.durationMinutes)||null;
      const freeMinutes=free&&filters.environment==='indoor'?indoorMinutes(sport,free):free,dayMinutes=coachMinutes&&freeMinutes?Math.min(coachMinutes,freeMinutes):coachMinutes||freeMinutes;
      const autoDuration=filters.durationMinutes==null&&dayMinutes>0?{durationMinutes:dayMinutes}:null;
      if(autoDuration)Object.assign(filters,{durationMinutes:autoDuration.durationMinutes,durationSoft:true});
      // Doporučená keeps to the day's time in the week plan (a length the athlete picks does not).
      const dayLimit=filters.durationMinutes==null||autoDuration?trainingBudget(prefs,date,null):null;
      if(dayLimit>0)filters.maxDurationMinutes=dayLimit;
      // With no type chosen, the type the coach recommends for the day ranks first.
      const coachKind=coach.recommendation?.session?.kind;if(!filters.system&&coachKind)filters.preferredSystem=coachKind==='long_endurance'?'endurance':coachKind==='vo2'?'vo2max':coachKind;
      return {date,coach,context,filters,autoDuration};
    };
    // Knihovna → Tri: the bricks (brick-workouts.js), their steps in the athlete's watts and paces.
    if(url.pathname==='/app/api/workouts/bricks'&&request.method==='GET'){
      const thresholds=await cached(env,ctx,'thresholds',()=>athleteThresholds(env)).catch(()=>({}));
      return Response.json({status:'ok',bricks:await libraryBricks(env.DB,{environment:url.searchParams.get('environment')==='outdoor'?'outdoor':'indoor',thresholds})},{headers:{'Cache-Control':'no-store'}});
    }
    if(url.pathname==='/app/api/workouts/search'&&request.method==='GET'){
      await cached(env,ctx,'reconcile:'+localToday(),async()=>{await reconcileWorkoutLibraryCompletions(env,ctx,internalAuth);return {done:true};});
      const {date,coach,context,filters,autoDuration}=await libraryDay(url.searchParams);
      const [result,thresholds]=await Promise.all([searchWorkoutLibrary(env.DB,filters,{...context,date}),cached(env,ctx,'thresholds',()=>athleteThresholds(env))]);
      result.autoDuration=autoDuration;result.coachPick={system:filters.preferredSystem||null,durationMinutes:autoDuration?.durationMinutes||null};
      // Few workouts of the chosen type: the app asks for the AI's own (/compose).
      // Not for swims: the AI writes rides and runs only.
      result.compose=sport!=='swim'&&date>=localToday()&&fewMatches(result.workouts,filters.system);
      // Step rows with watts or paces for each card.
      for(const w of result.workouts){let structure=[];try{structure=JSON.parse(w.structure_json||'[]')}catch{}w.steps=athleteSteps(structure,sport,w.environment,thresholds);w.duration_minutes=athleteMinutes(w,structure,sport,thresholds);
        // How to ride or run it, fuelling and terrain, as the web's workout card explains it.
        try{const e=explainWorkout(w,{environment:w.environment||filters.environment,thresholds,sport,experience:coach?.experience??null});w.guide={title:e.title,how:e.how||[],fueling:e.fueling||[],environment:e.environment||[],...(e.fuel?{fuel:e.fuel}:{})};}catch{w.guide=null;}}
      return Response.json({...result,date,athlete:{ftp:thresholds.ftp,indoorFtp:rideFtpFor(thresholds,'indoor').ftp,indoorFtpEstimated:rideFtpFor(thresholds,'indoor').estimated,source:thresholds.source,runThresholdPace:thresholds.runThresholdPace,runPaceSource:thresholds.runPaceSource},rankingContext:{...context,tsb:coach.readiness.tsb,readinessScore:coach.readiness.score},sourcePolicy:sport==='run'?L('Vlastní PFD běžecké tréninky, publikované výzkumné protokoly (Helgerud, Billat, Seiler, Daniels) a veřejně popsané metody s uvedením zdroje. Placené plány a aplikace se nekopírují.', 'Own PFD running workouts, published research protocols (Helgerud, Billat, Seiler, Daniels) and publicly described methods with their source. Paid plans and apps are not copied.'):L('Vlastní PFD workouty, publikované výzkumné protokoly a veřejně popsané tréninky profi s uvedením zdroje. Proprietární knihovny (TrainerRoad, Xert, JOIN, Zwift, TrainerDay) se nekopírují.', 'Own PFD workouts, published research protocols and publicly described pro workouts with their source. Proprietary libraries (TrainerRoad, Xert, JOIN, Zwift, TrainerDay) are not copied.')},{headers:{'Cache-Control':'no-store'}});
    }
    // The AI's own workout for the library's filters (Na míru od AI): the
    // chosen type, length and difficulty, or the coach's where none is chosen.
    // Same query as /search, plus variant ("Jiný návrh").
    if(url.pathname==='/app/api/workouts/compose'&&request.method==='POST'){
      assertTrainingAllowed(await getAthleteState(env.DB));
      const {date,coach,filters}=await libraryDay(url.searchParams);
      if(date<localToday()||sport==='swim')return Response.json({status:'empty'},{headers:{'Cache-Control':'no-store'}});
      const kind=filters.system||filters.preferredSystem||coach.recommendation?.session?.kind||'endurance',minutes=Number(filters.durationMinutes)||Number(coach.recommendation?.session?.durationMinutes)||(sport==='run'?45:60);
      const environment=filters.environment==='outdoor'?'outdoor':'indoor',variant=Math.max(0,Math.min(COMPOSE_VARIANTS,Number(url.searchParams.get('variant'))||0));
      const asked={minDifficulty:filters.minDifficulty??null,maxDifficulty:filters.maxDifficulty??null};
      asked.key=composeKey({date,sport,environment,kind:libraryKind(sport,kind),minutes,...asked,variant});
      const today={score:coach.readiness?.score,zone:coach.readiness?.status,feeling:await readinessCheckin(env.DB,date).catch(()=>null),ratings:await recentWorkoutRatings(env.DB,{sport,since:shiftDate(date,-42)})};
      const own=await composeWorkout(env,{sport,kind,minutes,coach,today,asked});
      if(!own)return Response.json({status:'empty'},{headers:{'Cache-Control':'no-store'}});
      const thresholds=await cached(env,ctx,'thresholds',()=>athleteThresholds(env)),w=renderForEnvironment(own,environment,{poolLength:thresholds?.poolLength});
      let structure=[];try{structure=JSON.parse(w.structure_json||'[]')}catch{}
      w.steps=athleteSteps(structure,sport,w.environment,thresholds);w.duration_minutes=athleteMinutes(w,structure,sport,thresholds);
      try{const e=explainWorkout(w,{environment:w.environment,thresholds,sport,experience:coach?.experience??null});w.guide={title:e.title,how:e.how||[],fueling:e.fueling||[],environment:e.environment||[],...(e.fuel?{fuel:e.fuel}:{})};}catch{w.guide=null;}
      return Response.json({status:'ok',workout:{...w,ai:own.ai},variant,more:variant<COMPOSE_VARIANTS},{headers:{'Cache-Control':'no-store'}});
    }
    // Knihovna → About this workout → the coach: the athlete's own words change
    // the workout's steps (editWorkout). Same query as /compose; body {workoutId, request}.
    // The new version is a workout of its own ("ai-<id>"), the original stays.
    if(url.pathname==='/app/api/workouts/edit'&&request.method==='POST'){
      assertTrainingAllowed(await getAthleteState(env.DB));
      const body=await request.json().catch(()=>({})),id=String(body.workoutId||'').slice(0,120);
      const original=id?await getWorkout(env.DB,id).catch(()=>null):null;
      if(!original||!['ride','run'].includes(original.sport||'ride'))return Response.json({status:'error',message:L('Tenhle trénink kouč upravit neumí.', 'The coach can\'t change this workout.')},{status:400});
      // The day's readiness for the edit; without it (Intervals down…) the edit still runs as on a green day.
      const {date,coach,filters}=await libraryDay(url.searchParams).catch(()=>({date:localToday(),coach:{},filters:{environment:url.searchParams.get('environment')}}));
      const out=await editWorkout(env,{workout:{...original,sport:original.sport||'ride'},request:body.request,today:{score:coach.readiness?.score,zone:coach.readiness?.status}}).catch(error=>{if(error?.status===402)return {refused:error};throw error;});
      if(out?.refused)return Response.json({status:'subscription_required',message:out.refused.message},{status:402});
      if(!out)return Response.json({status:'error',message:L('Kouč teď trénink upravit nedokázal. Zkus to říct jinak.', 'The coach couldn\'t change the workout this time. Try saying it another way.')},{headers:{'Cache-Control':'no-store'}});
      if(!out.workout)return Response.json({status:'ok',message:out.message},{headers:{'Cache-Control':'no-store'}});
      const kind=out.workout.sport,environment=filters.environment==='outdoor'?'outdoor':'indoor',thresholds=await cached(env,ctx,'thresholds',()=>athleteThresholds(env)),w=renderForEnvironment(out.workout,environment,{poolLength:thresholds?.poolLength});
      let structure=[];try{structure=JSON.parse(w.structure_json||'[]')}catch{}
      w.steps=athleteSteps(structure,kind,w.environment,thresholds);w.duration_minutes=athleteMinutes(w,structure,kind,thresholds);
      try{const e=explainWorkout(w,{environment:w.environment,thresholds,sport:kind,experience:coach?.experience??null});w.guide={title:e.title,how:e.how||[],fueling:e.fueling||[],environment:e.environment||[],...(e.fuel?{fuel:e.fuel}:{})};}catch{w.guide=null;}
      return Response.json({status:'ok',date,message:out.message,workout:{...w,ai:out.workout.ai}},{headers:{'Cache-Control':'no-store'}});
    }
    if(url.pathname==='/app/api/workouts/generate'&&request.method==='POST'){
      const body=await request.json().catch(()=>({}));
      const date=validDate(body.date)?body.date:localToday();
      if(date<localToday())return Response.json({status:'error',message:L('Vyber dnešní nebo budoucí datum.', 'Choose today or a future date.')},{status:400});
      let availabilityMinutes=Number.isFinite(Number(body.availabilityMinutes))&&Number(body.availabilityMinutes)>0?Number(body.availabilityMinutes):null;
      const genSport=body.sport==='run'||body.sport==='swim'?body.sport:'ride',minSport=genSport==='swim'?15:genSport==='run'?20:30;
      const userInitiated=body.userInitiated===true||Boolean(body.workoutId&&Number(body.resizeTo)>0);
      // The weekly planner's role for this day (long, easy, quality) steers the coach.
      assertTrainingAllowed(await getAthleteState(env.DB));
      const prefs=await getWeekPlan(env.DB,date),plan=await planForWeek(env,ctx,mondayOfDate(date)),weekRole=roleFor(prefs,date,genSport,plan.roles);
      // The calendar chip's length is the default, so the proposal matches what the week plan shows.
      const chip=prefs&&(plan.plan||!availabilityMinutes&&!body.resizeTo)?targetFor(await computeWeekTargets(env,ctx,mondayOfDate(date),prefs).catch(()=>null),date,genSport):null;
      const weekTarget=!availabilityMinutes&&!body.resizeTo?chip:null;
      // The training plan's session for the day (training-plans.js), unless the
      // athlete picked a workout or asked for another option.
      // A kind the athlete or the AI week asked for ("Plán týdne", week-ai.js) wins over the plan's and the role's.
      // A library workout (the chat's workoutId, "Změnit délku") passes the coach's
      // check for the day like an asked kind: a hard one on a day the coach keeps
      // easy (red, signs of illness, 48 h, a break…) gives way to the coach's own
      // session (Revize doporučování tréninků 2026-10-16, nález 2).
      let workoutId=body.workoutId?String(body.workoutId).slice(0,120):null;
      const askedWorkout=workoutId?await getWorkout(env.DB,workoutId.replace(/~\d+$/,'')).catch(()=>null):null;
      const libraryFocus=askedWorkout?FOCUS_OF[kindOfSystem(askedWorkout.primary_system)]||null:null;
      const askedFocus=Object.values(FOCUS_OF).includes(body.focus)?body.focus:libraryFocus;
      const planned=!workoutId&&!(Number(body.variant)>0)&&!askedFocus?chip?.plan||null:null;
      if(weekTarget?.minutes)availabilityMinutes=weekTarget.minutes;
      availabilityMinutes=trainingBudget(prefs,date,availabilityMinutes,{userInitiated});
      // A plan's first swims take less than the shortest swim otherwise offered.
      if(availabilityMinutes!=null&&availabilityMinutes<(genSport==='swim'&&planned?Math.min(minSport,Number(chip.minutes)||minSport):minSport))throw new Error(L('V tento den nemáš dost času na tento trénink.', 'You don\'t have enough time for this workout on this day.'));
      // The chip's place (the athlete's choice or the forecast) first, then the forecast.
      const weather=weekTarget?.environment||genSport==='swim'?{}:await weekForecast(env,ctx,prefs.location,mondayOfDate(date)),suggestedEnvironment=weekTarget?.environment?{environment:weekTarget.environment,reason:weekTarget.reason}:genSport==='swim'?{environment:'indoor',reason:''}:environmentFor(date,genSport,weather[date]);
      const environment=body.environment==='auto'||!body.environment?suggestedEnvironment.environment:body.environment;
      // Indoor is shorter (the chip already is when it says indoor).
      if(!userInitiated&&genSport!=='swim'&&environment==='indoor'&&weekTarget?.environment!=='indoor')availabilityMinutes=availabilityMinutes!=null?indoorMinutes(genSport,availabilityMinutes):genSport==='ride'?90:60;
      const planFocus=planned?({quality:systemOf(genSport,planned.family),test:'threshold',long:'long_endurance',easy:'endurance',recovery:'recovery'})[planned.kind]||null:null;
      const roleFocus=askedFocus||planFocus||weekRole?.focus;
      // "Upravit s AI" in the week plan sends insisted: the athlete's own change
      // passes the load rules like a chat card asked for again; red and illness
      // still hold (Petr 2026-10-27: "chci intervaly" gave the same ride).
      const goalOf=focus=>body.phase||focus?{...(body.phase?{phase:String(body.phase)}:{}),...(focus?{focus}:{}),...(planned?{plan:true}:{}),...(focus&&focus===askedFocus?{asked:true,...(body.fromCoach===true||body.insisted===true?{chat:true,...(body.insisted===true?{insisted:true}:{})}:{})}:{})}:null;
      const coachInputs={...await loadCoachInputs(env,ctx,internalAuth,date),athleteState:await getAthleteState(env.DB).catch(()=>null),availabilityMinutes,ownLength:userInitiated||ownLength(prefs,date,genSport),...await capabilitiesWithLevel(env.DB,genSport).then(c=>({capabilities:c.capabilities,experience:c.level,runBase:c.runBase})),sport:genSport};
      let coach=buildCyclingCoachV2({...coachInputs,goal:goalOf(roleFocus)});
      // A hard kind asked for on a red morning gives way to the coach's own choice.
      if(askedFocus&&!['recovery','endurance','long_endurance'].includes(askedFocus)&&coach.readiness?.status==='red')coach=buildCyclingCoachV2({...coachInputs,goal:goalOf(planFocus||weekRole?.focus)});
      const thresholds=await cached(env,ctx,'thresholds',()=>athleteThresholds(env));
      const resizeTo=Number.isFinite(Number(body.resizeTo))&&Number(body.resizeTo)>0?trainingBudget(prefs,date,Number(body.resizeTo),{userInitiated}):null;
      if(resizeTo!=null&&resizeTo<minSport){const min=minSport;throw new Error(L(`Trénink musí mít aspoň ${min} minut.`, `The workout must be at least ${min} minutes.`));}
      // The free time is a limit, not a target: the coach may want less (an easy
      // day, a beginner, a run that grows slowly). A length typed by the athlete wins.
      const coachMinutes=Number(coach.recommendation?.session?.durationMinutes)||null;
      const sessionMinutes=!userInitiated&&availabilityMinutes!=null&&coachMinutes?Math.min(availabilityMinutes,coachMinutes):availabilityMinutes;
      // The plan's workout when the coach keeps the day's intensity (planSessionFor);
      // else the coach's own session stands.
      const coachKind=coach.recommendation?.session?.kind,hardDay=isHardKind(coachKind);
      if(workoutId&&isHardKind(libraryFocus)&&!hardDay)workoutId=null;
      const session=planSessionFor(genSport,planned,{coachKind,minutes:resizeTo??sessionMinutes??(Number(chip?.minutes)||null),shiftBy:planned?levelShift(coachInputs.capabilities[systemOf(genSport,planned.family)]):0,swimCss:thresholds?.swimCss,asked:resizeTo!=null});
      let planWorkout=null;
      if(session){
        const base=await getWorkout(env.DB,session.id.replace(/~\d+$/,''));
        // Its own length when the plan has it: a race, a test, a swim's metres at the athlete's CSS.
        if(base)planWorkout={id:base.id,minutes:session.minutes??athleteMinutes(base,JSON.parse(base.structure_json||'[]'),genSport,thresholds)};
      }
      let generated=planWorkout?await generateWorkout(env.DB,{sport:genSport,environment,date,coach,thresholds,workoutId:planWorkout.id,resizeTo:planWorkout.minutes}):await generateWorkout(env.DB,{sport:genSport,environment,date,coach,availabilityMinutes:resizeTo??sessionMinutes,variant:body.variant,thresholds,workoutId,resizeTo});
      if(!planWorkout&&sessionMinutes&&resizeTo==null&&generated.workout?.duration_minutes>sessionMinutes)generated=await generateWorkout(env.DB,{sport:genSport,environment,date,coach,thresholds,workoutId:generated.workout.id,resizeTo:sessionMinutes});
      // Today's proposal in the library: the AI picks among the rules' safe
      // candidates for the morning and says why (ai-workout-pick.js).
      if(body.ai===true&&genSport!=='swim'&&date===localToday()&&!planWorkout&&!workoutId&&!(Number(body.variant)>0)&&resizeTo==null&&generated.status==='ok'){
        // aiBudgetMs (coach/pick after its answer): every AI call ends within it,
        // with a short wait for a free AI slot, so the work after the answer fits.
        const until=Number(body.aiBudgetMs)>0?Date.now()+Math.min(AI_BUDGET_MS,Number(body.aiBudgetMs)):null;
        const ask=until?(e,o)=>{const left=until-Date.now();return left<2000?Promise.reject(new Error('AI time for this answer is spent')):callOpenAI(e,{...o,slotWaitMs:Math.min(5000,Math.round(left/3)),timeoutMs:Math.min(o.timeoutMs||left,left)});}:null;
        const before=generated.workout?.id,today={score:coach.readiness?.score,zone:coach.readiness?.status,feeling:await readinessCheckin(env.DB,date).catch(()=>null),sleep:coach.readiness?.sleepMinutes!=null?{minutes:coach.readiness.sleepMinutes}:null,ratings:await recentWorkoutRatings(env.DB,{sport:genSport,since:shiftDate(date,-42)})};
        // Nothing in the library fits the day well: the AI writes its own (ai-workout-compose.js).
        // background (the library's proposal, option A): the coach writes after
        // the answer, the library's pick shows with aiPending until the app asks again.
        // The key holds the brief and the morning (a check-in or a sync that changes the zone asks anew).
        const ownMinutes=sessionMinutes||generated.durationMinutes;
        const bg=body.background===true&&ctx?.waitUntil?{key:composeKey({date,sport:genSport,environment,kind:coachKind,minutes:ownMinutes})+'|'+(coach.readiness?.status||'')+'|'+(today.feeling||''),defer:p=>ctx.waitUntil(p)}:{};
        const daily=await dailyOwnWorkout(env,generated.workout,{sport:genSport,kind:coachKind,minutes:ownMinutes,coach,today,focus:coachInputs.focus,experience:coachInputs.experience,runBase:coachInputs.runBase,thresholds,...bg,...(ask?{ask}:{})}),own=daily.workout;
        generated=own?{...generated,workout:renderForEnvironment(own,environment,{poolLength:thresholds?.poolLength}),alternatives:[generated.workout,...(generated.alternatives||[])].slice(0,3),ai:own.ai}:daily.pending?{...generated,aiPending:true}:daily.tried?generated:await aiWorkoutPick(env,generated,{sport:genSport,minutes:sessionMinutes,coach,today,focus:coachInputs.focus,...(ask?{ask}:{})});
        if(generated.workout?.id!==before)try{generated.explanation=explainWorkout(generated.workout,{coach,environment:generated.workout.environment||environment,thresholds,sport:genSport});}catch{}
      }
      const planInfo=planned&&plan.pw?{name:plan.pw.template.name,week:plan.pw.week,weeks:plan.pw.weeks,phase:plan.pw.spec.phase,kind:planned.kind,followed:Boolean(planWorkout)}:null;
      if(planInfo&&generated.explanation?.why){
        const head=planInfo.name+L(', týden ',', week ')+planInfo.week+'/'+planInfo.weeks;
        generated.explanation.why=[planWorkout?head+(planned.kind==='quality'?L(': klíčový trénink týdne.',': the key session of the week.'):planned.kind==='test'?L(': test na začátku a na konci plánu.',': the test at the start and end of the plan.'):planned.kind==='race'?L(': závod.',': race day.'):'.'):head+L(': klíčový trénink dnes nahrazuje lehčí, podle tvé připravenosti.',': today the key session gives way to an easier one, from your readiness.'),...generated.explanation.why];
      }
      // The library workout that gave way, so the chat can say the card differs.
      const replaced=askedWorkout&&!workoutId?{id:askedWorkout.id,name:askedWorkout.name,why:coach.recommendation?.adaptations||[]}:null;
      if(replaced&&generated.explanation?.why)generated.explanation.why=[L('„'+askedWorkout.name+'“ dnes nahrazuje lehčí trénink: ','Today “'+askedWorkout.name+'” gives way to an easier session: ')+(replaced.why.join(', ')||L('podle připravenosti a zátěže','from your readiness and load'))+'.',...generated.explanation.why];
      // Step rows with watts or paces, so the week plan's detail draws the workout's graph.
      for(const w of [generated.workout,...(generated.alternatives||[])]){if(!w||w.steps)continue;let structure=[];try{structure=JSON.parse(w.structure_json||'[]')}catch{}w.steps=athleteSteps(structure,genSport,w.environment,thresholds);w.duration_minutes=athleteMinutes(w,structure,genSport,thresholds);}
      // The kind asked for that the coach still eased (red, illness, a test
      // tomorrow…): what the session became and why, so the detail doesn't
      // promise intervals the steps don't have.
      const askedKind=askedFocus?Object.keys(FOCUS_OF).find(k=>FOCUS_OF[k]===askedFocus):null,givenKind=generated.status==='ok'&&generated.system?kindOfSystem(generated.system):null;
      const eased=askedKind&&givenKind&&givenKind!==askedKind&&!(askedKind==='long'&&givenKind==='endurance')&&!(genSport==='run'&&askedKind==='sweet_spot')?{kind:givenKind,focus:FOCUS_OF[givenKind]||null,why:(generated.adaptations||[]).join(', ')||null}:null;
      return Response.json({...generated,weekRole,weekTarget,plan:planInfo,...(eased?{eased}:{}),environmentReason:suggestedEnvironment.reason,...(replaced?{replaced}:{})},{headers:{'Cache-Control':'no-store'}});
    }
    if(url.pathname==='/app/api/workouts/feedback'&&request.method==='POST'){
      // Completion comes from the activity paired in Intervals.icu; the athlete adds RPE (and a note).
      const body=await request.json().catch(()=>({})),workoutId=String(body.workoutId||''),scheduledDate=String(body.scheduledDate||'');
      let completedPercent=Number(body.completedPercent),activityId=null;
      const link=validDate(scheduledDate)?await scheduledLink(env.DB,workoutId,scheduledDate):null;
      const m=link?await matchScheduledActivity(env,ctx,internalAuth,link):null;
      if(m){activityId=m.activityId;if(!Number.isFinite(completedPercent))completedPercent=m.completedPercent;}
      const manual=link?.intervals_event_id?.startsWith('local-')&&body.manualComplete===true;
      const minutes=Number(body.minutes);
      if(manual){if(scheduledDate>localToday()||!Number.isFinite(minutes)||minutes<=0||minutes>1440)return Response.json({message:L('Zadej skutečnou délku dokončeného tréninku.', 'Enter the actual duration of the completed workout.')},{status:400});completedPercent=Math.min(100,Math.round(minutes/link.duration_minutes*100));}
      if(!Number.isFinite(completedPercent))return Response.json({status:'error',message:L('K tomuto workoutu jsem v Intervals.icu zatím nenašel dokončenou aktivitu. RPE zadáš, až bude aktivita nahraná a spárovaná s plánem.', 'I haven\'t found a completed activity for this workout in Intervals.icu yet. You can enter the RPE once the activity is uploaded and matched with the plan.')},{status:409});
      const notes=typeof body.notes==='string'&&body.notes.trim()?body.notes.trim().slice(0,1000):null,rpe=body.rpe==null||body.rpe===''?null:Number(body.rpe);
      const result=await recordWorkoutFeedback(env.DB,{workoutId,scheduledDate,completedPercent,rpe,survey:'completed',notes});
      if(manual)await completeLocalWorkout(env.DB,link.intervals_event_id,{minutes,rpe,notes});
      const intervals=rpe!=null?await writeIntervalsRpe(env,activityId,rpe):{status:'skipped'};
      // The coach's note is written in the background; the dashboard picks it up.
      // Without AI access (consent, subscription, no key) it is the rule-based note, never sent to OpenAI.
      const reflect=validDate(scheduledDate),aiAllowed=Boolean(env.OPENAI_API_KEY)&&(await subscriptionStatus(env).catch(()=>({aiAccess:false}))).aiAccess;
      const ruleEnv={...env};if(!aiAllowed)delete ruleEnv.OPENAI_API_KEY;
      if(reflect)ctx.waitUntil(createReflection(ruleEnv,{date:scheduledDate,workoutId,rpe,notes},day=>reflectionData(env,ctx,internalAuth,day,workoutId)).catch(error=>console.error('Coach reflection failed',error.message)));
      return Response.json({...result,completedPercent,intervals,reflection:reflect?'pending':'unavailable'},{headers:{'Cache-Control':'no-store'}});
    }
    if(url.pathname==='/app/api/workouts/schedule'&&request.method==='POST'){
      const body=await request.json().catch(()=>({})),date=String(body.date||'');
      if(!validDate(date)||date<localToday())return Response.json({status:'error',message:L('Vyber dnešní nebo budoucí datum.', 'Choose today or a future date.')},{status:400});
      return Response.json(await scheduleWorkoutInIntervals(env,env.DB,{workoutId:String(body.workoutId||''),date,confirm:body.confirm===true,environment:body.environment,startTime:typeof body.startTime==='string'?body.startTime:null}),{headers:{'Cache-Control':'no-store'}});
    }
    // "Add to plan" under the coach's load sentence on Training (load-advice.js,
    // decision 6): one easy endurance session of the sport on the day the
    // advice named, generated as the library does and written only now, after the tap.
    if(url.pathname==='/app/api/workouts/add-easy'&&request.method==='POST'){
      const body=await request.json().catch(()=>({})),date=String(body.date||''),sport=['ride','run','swim'].includes(body.sport)?body.sport:null;
      if(!sport||!validDate(date)||date<=localToday()||date>shiftDate(localToday(),14))return Response.json({status:'error',message:L('Vyber den v příštích dvou týdnech.', 'Choose a day in the next two weeks.')},{status:400});
      // Once per day: a second tap (or the card again before the plan reloads) adds nothing.
      const already=await env.DB.prepare("SELECT 1 FROM workout_schedule_links WHERE user_id=? AND scheduled_date=? LIMIT 1").bind(env.USER_ID??env.DB.userId,date).first().catch(()=>null);
      if(already)return Response.json({status:'ok',already:true},{headers:{'Cache-Control':'no-store'}});
      const u=new URL('https://internal/app/api/workouts/generate');
      const g=await handleDashboardApi(new Request(u,{method:'POST',headers:{Origin:u.origin,'Content-Type':'application/json'},body:JSON.stringify({date,sport,environment:'auto',focus:'endurance',ai:false})}),env,ctx,u,{signedIn:true}).then(r=>r.json()).catch(()=>null);
      const w=g?.status==='ok'?g.workout:null;
      if(!w?.id)return Response.json({status:'error',message:g?.message||L('Trénink se nepodařilo připravit.', 'The workout could not be prepared.')},{status:409});
      return Response.json({...await scheduleWorkoutInIntervals(env,env.DB,{workoutId:String(w.id),date,confirm:true,environment:w.environment||'outdoor'}),title:w.name||null},{headers:{'Cache-Control':'no-store'}});
    }
  }catch(error){return Response.json({status:'error',message:error.message},{status:400})}
  return null;
}

function logoResponse() {
  // The Aurin mark (Rovnováha), the favicon of the public pages.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M6 46A36 36 0 0 1 78 46Z" fill="#F2B46B"/><path d="M22 54A36 36 0 0 0 94 54Z" fill="#3FA383"/></svg>`;
  return new Response(svg, { status: 200, headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "public, max-age=86400" } });
}


// The athlete's heart-rate zones and, with the location permission, a Google
// token for the route of a watch workout (watch-detail.js).
async function watchOptions(env){
  const t=await athleteThresholds(env).catch(()=>null);
  return {hrZones:t?.hrZones||[],thresholds:t,token:grantedExtras(env).location?()=>googleToken(env):null};
}
