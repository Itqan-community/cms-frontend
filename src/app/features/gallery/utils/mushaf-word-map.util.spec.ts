import { letters, mushafToOurs } from './mushaf-word-map.util';

describe('mushafToOurs', () => {
  it('numbers the words alike when both texts split the ayah alike, whatever the diacritics', () => {
    // Arrange
    const ours = ['بِسۡمِ', 'ٱللَّهِ', 'ٱلرَّحۡمَٰنِ'];
    const mushaf = ['بِسْمِ', 'ٱللَّهِ', 'ٱلرَّحْمَٰنِ'];

    // Act
    const map = mushafToOurs(ours, mushaf);

    // Assert
    expect(map).toEqual([1, 2, 3]);
  });

  it("puts both printed halves of a word we write as one on our word (An-Naml 20's مَالِيَ)", () => {
    // Arrange
    const ours = ['فَقَالَ', 'مَالِيَ', 'لَآ'];
    const mushaf = ['فَقَالَ', 'مَا', 'لِىَ', 'لَآ'];

    // Act
    const map = mushafToOurs(ours, mushaf);

    // Assert
    expect(map).toEqual([1, 2, 2, 3]);
  });

  it('keeps the printed numbers rather than guess when the letters disagree', () => {
    // Arrange / Act
    const map = mushafToOurs(['كَلِمَةٌ', 'أُخْرَى'], ['بِسْمِ', 'ٱللَّهِ']);

    // Assert
    expect(map).toEqual([1, 2]);
  });

  it('folds alif forms and drops marks when comparing letters', () => {
    // Arrange / Act / Assert
    expect(letters('ٱلۡعَٰلَمِينَ')).toBe(
      letters('الْعَالَمِينَ').replace('ا', 'ا').replace('عا', 'ع')
    );
    expect(letters('لِىَ')).toBe(letters('لِيَ'));
  });
});
