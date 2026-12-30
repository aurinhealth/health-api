// Account routes of the dashboard API: me, consent, passkeys, e-mail, sign-out,
// Apple ID, export and delete, subscription, training setup and onboarding.
import { firstLight } from "./first-light.js";
import { initialImport } from "./account-sync.js";
import { onboardingStatus, completeOnboarding } from "./onboarding.js";
import { subscriptionStatus } from "./subscription.js";
import { appAccountToken, saveAppInstall, saveAppTransaction, storePurchase } from "./app-store.js";
import { packMessagesLeft, packPurchases } from './coach-packs.js';
import { coachAllowance } from "./coach-allowance.js";
import { foodPhotoTrial } from "./food-photo-trial.js";
import { inFreeWeek } from "./ai-limit-share.js";
import { proBanner, closeProBanner } from "./pro-banner.js";
import { consentStatus, saveConsent } from "./consent.js";
import { missingProviders, connectionEnvironment, deleteConnectionSecret } from "./connection-secrets.js";
import { bumpCacheVersion } from "./api-cache.js";
import { appleIdentity, unlinkAppleIdentity, revokeApple } from "./apple-login.js";
import { handleSignOutEverywhere, signedOutElsewhere, handleDashboardLogout } from "./dashboard-auth.js";
import { aiAllowance } from "./ai-usage.js";
import { exportAccountStream, deleteAccount } from "./account-data.js";
import { listPasskeys, handlePasskeyApi } from "./passkeys.js";
import { handleEmailChange } from "./email-login.js";
import { requireStepUp, handleStepUpApi } from "./step-up.js";
import { emailConfigured } from "./email-sender.js";
import { L } from "./lang.js";
import { allowRequest } from "./ip-rate-limit.js";
import { localToday } from "./user-time.js";
import { internalTester } from "./staging.js";
import { appSettings, saveAppSettings } from "./app-settings.js";
import { profilePhoto, saveProfilePhoto, removeProfilePhoto } from "./profile-photo.js";
import { healthPaused, pauseHealthData, resumeHealth, resumeDone, resumeFailed } from "./health-pause.js";
import { firstImport, FIRST_IMPORT_PROVIDERS } from "./first-imports.js";

// Health data turned on again after a pause (health-pause.js): every connected
// service brings its history in again, as when it was connected.
function reimportAfterPause(env,ctx){
  ctx.waitUntil(initialImport(env,ctx,{force:true}).then(()=>bumpCacheVersion(env.DB)).catch(error=>console.error("Google and Intervals.icu import after pause failed",error.message)));
  for(const provider of FIRST_IMPORT_PROVIDERS)firstImport(env,ctx,provider);
}

export async function handleAccountApi(request,env,ctx,url,session,internalAuth){
  if (url.pathname === "/app/api/me" && request.method === "GET") {
    // All side by side: when D1 is busy, each read in turn would wait in its queue again.
    const [onboarding,ai,consent,apple,passkeys,founder]=await Promise.all([onboardingStatus(env),session.signedIn&&env.OPENAI_API_KEY?aiAllowance(env).catch(error=>{console.error('AI usage read failed',error.message);return null;}):null,session.signedIn?consentStatus(env):null,session.user?appleIdentity(env.RAW_DB,session.user.id):null,session.user?listPasskeys(env.RAW_DB,session.user.id):[],firstLight(env,session.signedIn ? session.user?.id : null)]);
    return Response.json({status:"ok",user:session.user||null,missingProviders:missingProviders(env),onboarding,ai,consent,apple,passkeys,founder,emailLogin:emailConfigured(env),internalTester:internalTester(env,session.user)},{headers:{"Cache-Control":"no-store"}});
  }
  // The app's own settings, kept with the account for a new install (app-settings.js).
  if(url.pathname==='/app/api/app-settings'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.method==='GET')return Response.json({status:'ok',...await appSettings(env.DB)},{headers:{'Cache-Control':'no-store'}});
    if(request.method!=='PUT')return Response.json({message:'Method not allowed'},{status:405});
    if(request.headers.get('Origin')&&request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    let body;try{body=await request.json();}catch{return Response.json({message:L('Neplatný požadavek.','Invalid request.')},{status:400});}
    try{return Response.json(await saveAppSettings(env.DB,body),{headers:{'Cache-Control':'no-store'}});}
    catch(error){return Response.json({message:error.message},{status:400});}
  }
  // The profile photo, kept with the account (profile-photo.js).
  if(url.pathname==='/app/api/profile/photo'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.method==='GET')return Response.json({status:'ok',...await profilePhoto(env.DB)},{headers:{'Cache-Control':'no-store'}});
    if(request.headers.get('Origin')&&request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    if(request.method==='DELETE')return Response.json(await removeProfilePhoto(env.DB),{headers:{'Cache-Control':'no-store'}});
    if(request.method!=='PUT')return Response.json({message:'Method not allowed'},{status:405});
    let body;try{body=await request.json();}catch{return Response.json({message:L('Neplatný požadavek.','Invalid request.')},{status:400});}
    try{return Response.json(await saveProfilePhoto(env.DB,body),{headers:{'Cache-Control':'no-store'}});}
    catch(error){return Response.json({message:error.message},{status:400});}
  }
  // Consent to health data (required) and to AI with OpenAI (optional); consent.js.
  if(url.pathname==='/app/api/consent'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    // Every change is kept for good (consent_events), so one account cannot fill the database.
    if(!(await allowRequest(env.RAW_DB||env.DB,'consent:'+Number(env.USER_ID),{minute:20,day:200})))return Response.json({message:L('Moc změn najednou. Zkus to za chvíli.','Too many changes at once. Try again in a moment.')},{status:429,headers:{'Retry-After':'60','Cache-Control':'no-store'}});
    const body=await request.json().catch(()=>({}));
    // Turning paused health data back on: the deletion finishes first (health-pause.js).
    const resuming=body?.health===true&&!session.user?.isOwner&&await healthPaused(env.RAW_DB||env.DB,env.USER_ID);
    // The pause entry stays held until the consent is saved, so no deletion runs meanwhile.
    const lock=resuming?await resumeHealth(env):null;
    if(lock?.blocked)return Response.json({status:'health_deleting',message:lock.blocked},{status:409,headers:{'Retry-After':'60','Cache-Control':'no-store'}});
    let result;
    try{result=await saveConsent(env,body);}
    catch(error){if(lock?.held)await resumeFailed(env);return Response.json({message:error.message},{status:400});}
    if(lock?.held)await resumeDone(env);
    if(resuming){await bumpCacheVersion(env.DB);reimportAfterPause(env,ctx);}
    return Response.json(result,{headers:{'Cache-Control':'no-store'}});
  }
  // Confirming it's you (step-up.js), which adding a passkey, changing the e-mail, the export, pausing health data and
  // deleting the account ask for once their own checks have passed.
  if (url.pathname.startsWith("/app/api/account/step-up/")) return handleStepUpApi(request, env, url, session);
  const stepUp = () => requireStepUp(request, env, session);
  // Settings → Privacy and data → Pause health data: the consent is withdrawn and
  // the health data deleted; the account stays (health-pause.js).
  if(url.pathname==='/app/api/health-pause'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    const body=await request.json().catch(()=>({}));
    if(String(body.confirm||'').trim().toUpperCase()!=='PAUSE')return Response.json({message:L('Potvrzení chybí.', 'The confirmation is missing.')},{status:400});
    // It deletes data for good, so as with the export and deleting the account (step-up.js).
    const unconfirmed=await stepUp();if(unconfirmed)return unconfirmed;
    try{const result=await pauseHealthData(env,session.user);await bumpCacheVersion(env.DB);return Response.json({...result,consent:await consentStatus(env)},{headers:{'Cache-Control':'no-store'}});}
    catch(error){return Response.json({message:error.message},{status:400});}
  }
  if (url.pathname.startsWith("/app/api/passkeys")) {
    const passkeyApi = await handlePasskeyApi(request, env, url, session, ctx, stepUp);
    if (passkeyApi) return passkeyApi;
  }
  if (url.pathname.startsWith("/app/api/account/email/")) {
    const emailChange = await handleEmailChange(request, env, url, session, ctx, stepUp);
    if (emailChange) return emailChange;
  }
  // Settings → Účet: every other device is signed out; this one gets a fresh cookie.
  if (url.pathname === "/app/api/account/sign-out-everywhere") return handleSignOutEverywhere(request, env, url, session, ctx);
  // Settings → Účet: unlinks the Apple ID, once the user confirmed it's them (step-up.js): a stolen
  // session must not take away a way to sign in (security review 2026-11-04, point 41).
  if (url.pathname === "/app/api/me/apple" && request.method === "DELETE") {
    if (!session.signedIn) return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if (request.headers.get("Origin") !== url.origin) return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    const unconfirmed=await stepUp();if(unconfirmed)return unconfirmed;
    await unlinkAppleIdentity(env.RAW_DB, session.user.id);
    // The app's Apple sign-in is given back too, when the app made one.
    const keys = await connectionEnvironment(env);
    // A refused revoke keeps the token, so deleting the account later tries again.
    if (keys.APPLE_REFRESH_TOKEN && (await revokeApple(keys)) !== "failed") await deleteConnectionSecret(env, "apple");
    // Whoever is signed in through that Apple ID elsewhere is signed out; this device stays.
    return signedOutElsewhere(env.RAW_DB, session.user.id, env, Response.json({status:"ok"},{headers:{"Cache-Control":"no-store"}}), request);
  }
  // The user's own data: download everything, or delete the account with it.
  if(url.pathname==='/app/api/account/export'&&request.method==='GET'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    const unconfirmed=await stepUp();if(unconfirmed)return unconfirmed;
    // NDJSON, streamed page by page (account-data.js): a large account never sits in memory whole.
    return new Response(exportAccountStream(env,session.user),{headers:{'Content-Type':'application/x-ndjson; charset=utf-8','Content-Disposition':'attachment; filename="aurin-data-'+localToday()+'.ndjson"','Cache-Control':'no-store'}});
  }
  if(url.pathname==='/app/api/account/delete'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    const body=await request.json().catch(()=>({}));
    if(String(body.confirm||'').trim().toUpperCase()!=='SMAZAT')return Response.json({message:L('Pro potvrzení napiš SMAZAT.', 'To confirm, type SMAZAT.')},{status:400});
    const unconfirmed=await stepUp();if(unconfirmed)return unconfirmed;
    try{
      const result=await deleteAccount(await connectionEnvironment(env),session.user);
      // The session cookie goes too.
      return Response.json(result,{headers:{'Cache-Control':'no-store','Set-Cookie':handleDashboardLogout().headers.get('Set-Cookie')}});
    }catch(error){return Response.json({message:error.message},{status:400});}
  }
  // With the week's coach messages, which Settings → Aurin Pro shows from 75 % on (coach-allowance.js).
  // The purchase as the App Store last told it, and the account's appAccountToken for the next one (app-store.js).
  if(url.pathname==='/app/api/subscription'&&request.method==='GET'){
    const store=session.signedIn?await Promise.all([appAccountToken(env),storePurchase(env)]).catch(error=>{console.error('App Store row failed',error.message);return [null,null];}):[null,null];
    const status=await subscriptionStatus(env);
    // Coach message packs only where they can be used right away: not in the free week.
    const packsOnSale=status.checkoutAvailable&&!await inFreeWeek(env).catch(()=>false);
    // The month's free photos of food, only where they apply: the paywall on, no Pro (food-photo-trial.js).
    const photoTrial=status.mode==='paid'&&status.plan!=='ai'?await foodPhotoTrial(env).catch(()=>null):null;
    // The Pro banner on Today (pro-banner.js): shown or not, and which offer.
    const banner=session.signedIn?await proBanner(env,status).catch(error=>{console.error('Pro banner read failed',error.message);return null;}):null;
    return Response.json({...status,packsOnSale,coachAllowance:await coachAllowance(env).catch(()=>null),photoTrial,proBanner:banner,appAccountToken:store[0],purchase:store[1]},{headers:{'Cache-Control':'no-store'}});
  }
  // ✕ on the Pro banner: it comes back in 7 days, after the third close in 30 (pro-banner.js).
  if(url.pathname==='/app/api/pro-banner/close'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    await closeProBanner(env.DB);
    return Response.json({status:'ok',proBanner:await proBanner(env,await subscriptionStatus(env))},{headers:{'Cache-Control':'no-store'}});
  }
  // Extra coach messages: how many are left and the purchases, for "Your purchases" (coach-packs.js).
  if(url.pathname==='/app/api/coach-packs'&&request.method==='GET'){
    return Response.json({status:'ok',left:await packMessagesLeft(env),purchases:await packPurchases(env)},{headers:{'Cache-Control':'no-store'}});
  }
  // A signed transaction the app saw: a purchase, a renewal, a restore or a redeemed code.
  if(url.pathname==='/app/api/subscription/transaction'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{return Response.json(await saveAppTransaction(env,await request.json().catch(()=>({}))),{headers:{'Cache-Control':'no-store'}});}
    catch(error){if(error.status)return Response.json({status:'error',message:error.message},{status:error.status});throw error;}
  }
  // Apple's signed AppTransaction: a TestFlight build or the App Store one (ai-limit-share.js groups).
  if(url.pathname==='/app/api/subscription/install'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{return Response.json(await saveAppInstall(env,await request.json().catch(()=>({}))),{headers:{'Cache-Control':'no-store'}});}
    catch(error){if(error.status)return Response.json({status:'error',message:error.message},{status:error.status});throw error;}
  }
  if(url.pathname==='/app/api/onboarding'){
    if(request.method==='GET')return Response.json(await onboardingStatus(env),{headers:{'Cache-Control':'no-store'}});
    if(request.method==='POST'){
      if(!session.signedIn||request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
      try{const result=await completeOnboarding(env,await request.json());await bumpCacheVersion(env.DB);const sync=await initialImport(env,ctx);return Response.json({...result,sync});}
      catch(error){return Response.json({message:error.message},{status:400});}
    }
  }
}
