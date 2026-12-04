import { describe, expect, it } from 'vitest';
import { asksForPerson, BUTTON, faqAnswer, greeting } from '../src/support/faq';

/** What the help chat's assistant says about the "talk to a person" button, and when words do what it does. */
describe('support chat words', () => {
  it('hears a request for a person in every interface language', () => {
    for (const text of [
      'operator kerak', 'Operatorga ulang', 'odam bilan gaplashmoqchiman', 'jonli xodim kerak',
      'Позовите оператора', 'хочу поговорить с человеком', 'нужен живой человек',
      'I want to talk to a person', 'Can I speak to a human?', 'customer service please',
      'Operatörle görüşmek istiyorum', 'canlı destek', 'оператор керек', 'адаммен сөйлескім келеді',
      'أريد التحدث مع موظف', 'خدمة العملاء', '转人工', '我要找客服', 'quiero hablar con una persona', 'operador por favor',
    ]) expect(asksForPerson(text), text).toBe(true);
  });

  it('leaves ordinary questions to the assistant, even when they mention staff', () => {
    for (const text of [
      "Xodimlar chekni qachon tasdiqlaydi?", 'Jonli efir qachon boshlanadi?', "Kursga qanday to'lov qilaman?",
      'Операционная система не важна?', 'Как оплатить курс?', 'How do refunds work?', '人工智能课程多少钱？', 'odamlar ko‘p',
    ]) expect(asksForPerson(text), text).toBe(false);
  });

  it('names the button exactly as the chat shows it', () => {
    expect(greeting('uz')).toContain(`«${BUTTON.uz}»`);
    expect(greeting('kk')).toContain(`«${BUTTON.kk}»`);
    expect(greeting('es')).toContain(`“${BUTTON.es}”`);
    expect(faqAnswer('uz', 'qwerty')).toContain(`«${BUTTON.uz}»`);
    expect(faqAnswer('zh', 'qwerty')).toContain(`“${BUTTON.zh}”`);
  });
});
