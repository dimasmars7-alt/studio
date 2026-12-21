const networkMessages=/failed to fetch|networkerror|network request failed|load failed|econnreset|enotfound|offline/i;
const invalidCredentials=/invalid login credentials|invalid credentials|email or password.{0,30}(invalid|wrong)|wrong.{0,30}(email|password)/i;
const emailNotConfirmed=/email not confirmed|email_not_confirmed|confirm your email/i;
const accountExists=/user already registered|user_already_exists|email already exists|user with this email already exists/i;
const rateLimit=/rate limit|too many requests|over_email_send_rate_limit|over_request_rate_limit|after \d+ seconds/i;
const sessionMessages=/jwt|token.*expired|expired.*token|invalid.*token|not authenticated|unauthenticated/i;
const conflictMessages=/sync_conflict|conflict|версия данных изменилась/i;
const englishOnly=/^[\p{Script=Latin}\p{N}\s.,:;!?'"()\[\]{}\/_=+-]+$/u;

export function errorMessage(error,fallback='Не удалось выполнить действие. Повторите попытку.'){
 const status=Number(error?.status||error?.response?.status||0),code=String(error?.code||'').toLowerCase(),raw=String(error?.message||error||'').trim();
 const text=(raw+' '+code).toLowerCase();
 if(invalidCredentials.test(text))return 'Неверная почта или пароль. Проверьте данные и попробуйте снова.';
 if(emailNotConfirmed.test(text))return 'Подтвердите адрес электронной почты по письму, затем войдите снова.';
 if(accountExists.test(text))return 'Аккаунт с таким адресом уже существует. Войдите или восстановите пароль.';
 if(/weak_password|password.{0,20}(too short|at least|minimum|weak)|password should/i.test(text))return 'Пароль слишком короткий или ненадёжный. Используйте не менее 8 символов.';
 if(/user not found|email not found|invalid email/i.test(text))return 'Проверьте адрес электронной почты и попробуйте снова.';
 if(/invitation_exists/.test(text))return 'Для этого адреса уже есть действующее приглашение. Отзовите его перед созданием нового.';
 if(/already_member/.test(text))return 'У этого аккаунта уже есть доступ к организации.';
 if(/recipient_name_required/.test(text))return 'Укажите имя получателя приглашения.';
 if(/invalid_name/.test(text))return 'Проверьте название и попробуйте снова.';
 if(!raw&&typeof navigator!=='undefined'&&navigator.onLine===false)return 'Нет подключения к интернету. Данные сохраняются на устройстве и синхронизируются после восстановления связи.';
 if(status===401||sessionMessages.test(raw)||code.includes('auth'))return 'Сессия истекла. Войдите в аккаунт снова, чтобы продолжить.';
 if(status===403||/forbidden|permission denied|доступ запрещён/i.test(raw))return 'Недостаточно прав для этого действия. Обратитесь к владельцу организации.';
 if(code==='sync_conflict'||conflictMessages.test(raw))return 'Данные изменились на другом устройстве. Обновите страницу и повторите действие.';
 if(networkMessages.test(raw)||(typeof navigator!=='undefined'&&navigator.onLine===false))return 'Нет подключения к интернету. Данные сохранены на устройстве и будут отправлены после восстановления связи.';
 if(status===408||status===429||status>=500||code==='cloud_circuit_open'||rateLimit.test(text))return 'Сервер временно недоступен или получил слишком много запросов. Повторите попытку позже.';
 if(status===404)return 'Запрошенные данные не найдены. Обновите страницу и попробуйте снова.';
 if(raw&&!englishOnly.test(raw))return raw;
 return fallback;
}
