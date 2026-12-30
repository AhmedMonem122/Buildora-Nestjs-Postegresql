import { buildContactTemplate, CONTACT_MESSAGE_TAG } from './contact.js';

describe('contact template', () => {
  it('renders HTML and text with escaped user content', () => {
    const template = buildContactTemplate({
      name: 'Mona <script>alert(1)</script>',
      email: 'mona@example.test',
      subject: 'Quote',
      message: 'Please send a quote for 200 bags.',
    });

    expect(CONTACT_MESSAGE_TAG).toBe('contact-message');
    expect(template.subject).toContain('Quote');
    expect(template.html).toContain('mona@example.test');
    expect(template.html).toContain('Please send a quote for 200 bags.');
    expect(template.html).not.toContain('<script>');
    expect(template.text).toContain('Name: Mona');
  });

  it('omits the subject row when no subject is supplied', () => {
    const template = buildContactTemplate({
      name: 'Mona',
      email: 'mona@example.test',
      message: 'Hello from the contact form.',
    });

    expect(template.subject).toBe('Contact form: message from Mona');
    expect(template.text).not.toContain('Subject:');
  });
});
