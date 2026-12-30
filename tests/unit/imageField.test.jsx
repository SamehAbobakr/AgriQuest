// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { ImageField } from '../../src/pages/admin/Crud';
import { uploadImage } from '../../src/lib/upload';

vi.mock('../../src/lib/upload', () => ({ uploadImage: vi.fn() }));

function Harness() {
  const [value, setValue] = useState('');
  return (
    <div>
      <ImageField value={value} onChange={setValue} />
      <output>{value}</output>
    </div>
  );
}

function fileInput() {
  return document.querySelector('input[type=file]');
}

function urlInput() {
  return document.querySelector('input[placeholder="أو الصق رابط الصورة"]');
}

describe('ImageField upload states', () => {
  beforeEach(() => uploadImage.mockReset());

  it('shows success and the uploaded preview before the form is saved', async () => {
    uploadImage.mockResolvedValue('https://media.example.com/covers/a.png');
    render(<Harness />);

    fireEvent.change(fileInput(), { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } });
    await waitFor(() => expect(screen.getByText('تم رفع الصورة بنجاح')).toBeInTheDocument());
    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://media.example.com/covers/a.png');
  });

  it('uses a manual URL directly without calling the upload endpoint', async () => {
    render(<Harness />);
    fireEvent.change(urlInput(), { target: { value: 'https://media.example.com/manual.webp' } });
    await waitFor(() => expect(screen.getByText('سيُستخدم هذا الرابط مباشرة')).toBeInTheDocument());
    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://media.example.com/manual.webp');
    expect(uploadImage).not.toHaveBeenCalled();
  });
});