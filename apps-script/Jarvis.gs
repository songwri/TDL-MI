/**
 * 월요일 아침 티아 브리핑 메일 (Google Apps Script)
 *
 * 시트 Weekly_Briefs 탭에 준비된 브리핑을 매주 월요일 7시 30분에 메일로 보냅니다. 무료이고 별도 서비스가 필요 없습니다.
 *
 * 설치: Apps Script 편집기 왼쪽 "파일" 옆 + > 스크립트 > 이름 Jarvis > 이 코드를 전부 붙여 넣기 > 아래 두 값 입력 > 저장
 *       > 위쪽 함수 목록에서 installJarvis 선택 > 실행 > 권한 허용
 *       Code.gs 는 건드리지 않습니다. 다시 배포할 필요도 없습니다.
 * 시험: sendJarvisTest 를 실행하면 지금 준비된 브리핑을 본인만 한 통 받습니다. (팀 주소를 적어 둔 뒤에도 본인에게만 갑니다)
 * 팀 발송: 검수가 끝나면 TEAM_TO 에 팀 주소를 적고 저장합니다. 다음 월요일부터 팀 전원에게 갑니다.
 * 함수 이름의 Jarvis 는 예전 이름입니다. 이미 설치한 월요일 예약이 이 이름으로 걸려 있어 바꾸지 않습니다.
 * 중지: stopJarvis 를 실행합니다.
 */

// 메일 맨 위에 '○○의 인텔리전트 티아' 로 표시할 이름. 예: '홍길동 책임'
var OWNER_NAME = '책임';

// 검수용 메일을 받을 본인 주소. 비워 두면 이 스크립트를 설치한 구글 계정으로 보냅니다
var MAIL_TO = '';

// 팀 발송 주소. 비어 있는 동안은 본인에게만 갑니다. 여러 명은 쉼표로 구분하거나 팀 메일링 주소 하나
var TEAM_TO = '';

// 보낸 사람 이름은 메일 제목 맨 앞의 [이름]을 따라간다 (이름이 바뀌어도 이 스크립트를 고칠 필요 없음). 아래는 제목에 이름이 없을 때 쓰는 값
var SENDER_NAME = '티아';

var JARVIS_SHEET = 'Weekly_Briefs';
var JARVIS_TZ = 'Asia/Seoul';

function installJarvis() {
  stopJarvis();
  // 매주 월요일 5~6시 사이에 깨어나, 그날 7시 30분 발송을 예약한다 (주간 예약만으로는 30분을 정확히 맞출 수 없음)
  ScriptApp.newTrigger('jarvisWakeUp').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(5).inTimezone(JARVIS_TZ).create();
  // 메일 권한을 지금 받아 두고, 받는 주소를 기록으로 보여 준다
  Logger.log('설치 완료. 매주 월요일 7시 30분쯤 ' + (TEAM_TO || jarvisMe_()) + ' 로 보냅니다. (오늘 남은 발송 한도 ' + MailApp.getRemainingDailyQuota() + '통)');
}

function stopJarvis() {
  jarvisClear_('jarvisWakeUp');
  jarvisClear_('jarvisDeliver');
}

function jarvisWakeUp() {
  var at = new Date(jarvisToday_() + 'T07:30:00+09:00');
  jarvisClear_('jarvisDeliver');
  PropertiesService.getScriptProperties().setProperty('JARVIS_TRIES', '0');
  if (at.getTime() <= Date.now()) return jarvisDeliver();
  ScriptApp.newTrigger('jarvisDeliver').timeBased().at(at).create();
}

function jarvisDeliver() {
  var props = PropertiesService.getScriptProperties();
  jarvisClear_('jarvisDeliver');
  var key = jarvisToday_();
  if (props.getProperty('JARVIS_SENT') === key) return; // 같은 주에 두 번 보내지 않는다
  var brief = jarvisFind_(key);
  if (brief) {
    jarvisSend_(brief, TEAM_TO || jarvisMe_(), '');
    props.setProperty('JARVIS_SENT', key);
    return;
  }
  // 브리핑이 아직 없으면 30분 뒤 다시 (최대 6번), 그래도 없으면 이유를 알린다
  var tries = Number(props.getProperty('JARVIS_TRIES') || 0) + 1;
  props.setProperty('JARVIS_TRIES', String(tries));
  if (tries <= 6) {
    ScriptApp.newTrigger('jarvisDeliver').timeBased().after(30 * 60 * 1000).create();
    return;
  }
  MailApp.sendEmail({ to: jarvisMe_(), name: SENDER_NAME, subject: '[' + SENDER_NAME + '] 이번 주 브리핑을 준비하지 못했습니다', body: '시트에 오늘 날짜(' + key + ')의 브리핑이 없습니다.\nGitHub 저장소의 Actions > weekly-brief 실행 결과를 확인해 주세요.' });
}

/** 시험 발송: 가장 최근 브리핑을 지금 보낸다 (월요일 발송에는 영향 없음) */
function sendJarvisTest() {
  var brief = jarvisFind_(null);
  if (!brief) throw new Error('시트 ' + JARVIS_SHEET + ' 탭에 브리핑이 없습니다. GitHub Actions 의 weekly-brief 를 먼저 한 번 실행해 주세요.');
  jarvisSend_(brief, jarvisMe_(), '(시험) ');
  Logger.log(brief.key + ' 브리핑을 ' + jarvisMe_() + ' 로 보냈습니다.');
}

function jarvisMe_() {
  return MAIL_TO || Session.getEffectiveUser().getEmail();
}

function jarvisToday_() {
  return Utilities.formatDate(new Date(), JARVIS_TZ, 'yyyy-MM-dd');
}

function jarvisClear_(name) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === name) ScriptApp.deleteTrigger(t);
  });
}

// key 가 null 이면 마지막 줄. 열: 발송일, 제목, 해설 주제, 생성일시, 글자 버전, HTML 3칸, 이미지 10칸
function jarvisFind_(key) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(JARVIS_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return null;
  var keys = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
  for (var i = keys.length - 1; i >= 0; i--) {
    if (!keys[i][0] || (key !== null && String(keys[i][0]) !== key)) continue;
    var r = sheet.getRange(i + 2, 1, 1, Math.min(18, sheet.getMaxColumns())).getValues()[0];
    return { key: String(r[0]), subject: String(r[1]), text: String(r[4]), html: r.slice(5, 8).join(''), images: JSON.parse(r.slice(8).join('') || '{}') };
  }
  return null;
}

function jarvisSend_(brief, to, prefix) {
  var images = {};
  Object.keys(brief.images).forEach(function (id) {
    images[id] = Utilities.newBlob(Utilities.base64Decode(brief.images[id]), 'image/png', id + '.png');
  });
  var safe = OWNER_NAME.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  var sender = /^\[([^\]]+)\]/.exec(brief.subject);
  MailApp.sendEmail({
    to: to,
    replyTo: jarvisMe_(), // 받은 분의 회신은 본인 주소로
    name: sender ? sender[1] : SENDER_NAME,
    subject: prefix + brief.subject,
    body: brief.text.split('{{OWNER}}').join(OWNER_NAME),
    htmlBody: brief.html.split('{{OWNER}}').join(safe),
    inlineImages: images
  });
}
