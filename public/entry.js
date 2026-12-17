import { projectUrl, publishableKey, localFixture } from './config.js';
import { safe } from './views.js';
import * as local from './storage.js';
import { cloudStore } from './cloud.js';

const root = document.querySelector('#app');
function card(title,body) {
  root.innerHTML = `<main id="main" class="auth-main" tabindex="-1"><section class="auth-card"><img class="auth-brand" src="/assets/reverse.svg" alt="Merit"><h1>${title}</h1>${body}<p role="status" class="auth-message"></p></section></main>`;
}
function showError(error) {
  root.querySelector('.auth-message').textContent = error?.message || 'Unable to connect. Please try again.';
}

async function begin() {
  if (localFixture) {
    const {openMerit} = await import('./app.js');
    return openMerit(local);
  }
  await new Promise((resolve,reject) => {
    const script = document.createElement('script');
    script.src = '/vendor/supabase.js';
    script.onload = resolve;
    script.onerror = () => reject(new Error('Unable to load Google sign-in. Reload and try again.'));
    document.head.append(script);
  });
  const client = globalThis.supabase.createClient(projectUrl,publishableKey,{auth:{flowType:'pkce'}});
  const params = new URLSearchParams(location.search);
  const {data,error} = await client.auth.getSession();
  const user = data?.session?.user;
  // The SDK handles the redirect before getSession resolves. Discard callback parameters afterward.
  if (params.has('code') || params.has('error') || location.hash.includes('error=')) history.replaceState(null,'','/');
  client.auth.onAuthStateChange((event,session) => {
    if (event !== 'INITIAL_SESSION' && (session?.user?.id ?? null) !== (user?.id ?? null)) location.replace('/');
  });
  if (!user) {
    card('Welcome to Merit','<p>Sign in or create an account to track study time and goals.</p><button class="button primary" id="google-sign-in">Continue with Google</button>');
    if (error || params.has('error') || params.has('code')) showError(error ?? new Error('Sign-in did not finish. Try again.'));
    root.querySelector('button').onclick = async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const {error} = await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+'/',queryParams:{prompt:'select_account'}}});
        if (error) throw error;
      } catch (error) { showError(error); button.disabled = false; }
    };
    return;
  }
  if (error) throw error;
  const store = cloudStore(client,user);
  async function enroll(fields = {}) {
    const {error} = await client.rpc('merit_enroll',fields);
    if (error) throw error;
    return store.readSettings();
  }
  const settings = await enroll();
  async function open(settings) {
    const {openMerit} = await import('./app.js');
    await openMerit(store,settings);
  }
  if (settings.roles.length) return open(settings);
  card('Create your profile',`<p>${safe(user.email)}</p><form class="auth-form">
    <label>Display name<input name="displayName" maxlength="40" required autocomplete="given-name"></label>
    <label>Account type<select name="kind"><option value="student">Student</option><option value="parent">Parent</option></select></label>
    <label id="theme-field">Study theme<select name="theme"><option value="twilight">Twilight</option><option value="meadow">Flower Meadow</option></select></label>
    <button class="button primary">Create account</button></form><button class="text-button" id="sign-out">Sign out</button>`);
  const form = root.querySelector('form');
  form.elements.kind.onchange = () => root.querySelector('#theme-field').hidden = form.elements.kind.value === 'parent';
  root.querySelector('#sign-out').onclick = () => store.signOut().catch(showError);
  form.onsubmit = async event => {
    event.preventDefault();
    const submit = form.querySelector('button');
    submit.disabled = true;
    try {
      const next = await enroll({account_kind:form.elements.kind.value,display_name:form.elements.displayName.value.trim(),student_theme:form.elements.theme.value});
      await open(next);
    } catch (error) { showError(error); submit.disabled = false; }
  };
}
begin().catch(error => {
  card('Merit could not open','<button class="button primary" id="retry">Try again</button>');
  showError(error);
  root.querySelector('#retry').onclick = () => location.reload();
});
